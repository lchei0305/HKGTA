import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { TilesRenderer, WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import type { WeatherTimeMode } from './types';

// Official Hong Kong Lands Department CSDI 2026 Photorealistic 3D Visualisation Map (full HK territory)
const LANDSD_ROOT_URL = 'https://data.map.gov.hk/api/3d-data/3dtiles/f2/tileset.json';
const LANDSD_PUBLIC_CSDI_KEY =
  (import.meta.env.VITE_HK_LANDSD_3D_KEY as string | undefined) ||
  '3967f8f365694e0798af3e7678509421';

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _enuMatrix = new THREE.Matrix4();
const _rotXNeg90 = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

export class HKLandsD3DTiles {
  public readonly tiles: TilesRenderer;
  public readonly group: THREE.Group;
  private ktx2Loader: KTX2Loader;
  private raycaster: THREE.Raycaster;
  private weatherTint = new THREE.Color(0xffffff);
  private loadedTiles = 0;

  constructor(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, anchorLat: number, anchorLng: number) {
    this.raycaster = new THREE.Raycaster();

    // Configure local KTX2 Basis Universal transcoder (hosted in /public/basis/ — zero CDN dependency!)
    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath('/basis/');
    this.ktx2Loader.setWorkerLimit(4);
    this.ktx2Loader.detectSupport(renderer);

    this.tiles = new TilesRenderer(LANDSD_ROOT_URL);
    this.tiles.errorTarget = 8; // Crisp high-detail 2026 HK streets & buildings
    this.tiles.maxDepth = 26;
    this.tiles.loadSiblings = true;

    // Plugin 1: Append LandsD CSDI public open-data key to every sub-tileset & .b3dm tile URL
    this.tiles.registerPlugin({
      name: 'HK_LANDSD_KEY_PLUGIN',
      preprocessURL(uri: string) {
        try {
          const url = new URL(uri, LANDSD_ROOT_URL);
          if (!url.searchParams.has('key')) {
            url.searchParams.set('key', LANDSD_PUBLIC_CSDI_KEY);
          }
          return url.toString();
        } catch {
          return uri;
        }
      },
    });

    // Plugin 2: KTX2 texture decoder for Hong Kong LandsD .b3dm glTF meshes.
    // LandsD's 3D tiles embed KTX2 textures directly on `textureDef.source` (mimeType: 'image/ktx2')
    // without declaring `KHR_texture_basisu`, so we intercept those textures and route them to KTX2Loader.
    const ktx2Loader = this.ktx2Loader;
    const directKtx2Plugin = (parser: {
      json: {
        textures?: Array<{ source?: number; extensions?: Record<string, unknown> }>;
        images?: Array<{ mimeType?: string; name?: string; uri?: string }>;
      };
      loadTextureImage: (
        textureIndex: number,
        sourceIndex: number,
        loader: KTX2Loader
      ) => Promise<THREE.Texture>;
    }) => ({
      name: 'HK_LANDSD_DIRECT_KTX2',
      loadTexture(textureIndex: number) {
        const textureDef = parser.json.textures?.[textureIndex];
        if (!textureDef || textureDef.source === undefined) return null;
        if (textureDef.extensions && 'KHR_texture_basisu' in textureDef.extensions) {
          return null;
        }
        const imageDef = parser.json.images?.[textureDef.source];
        const isKtx2 =
          imageDef?.mimeType === 'image/ktx2' ||
          imageDef?.name?.toLowerCase().endsWith('.ktx2') ||
          imageDef?.uri?.toLowerCase().endsWith('.ktx2');
        if (!isKtx2) return null;
        return parser.loadTextureImage(textureIndex, textureDef.source, ktx2Loader);
      },
    });

    this.tiles.registerPlugin(
      new GLTFExtensionsPlugin({
        ktxLoader: this.ktx2Loader,
        rtc: true,
        autoDispose: false,
        plugins: [directKtx2Plugin],
      })
    );

    // Style & beautify every loaded 3D tile mesh as it streams in
    this.tiles.addEventListener('load-model', (e: { scene?: THREE.Object3D }) => {
      this.loadedTiles++;
      if (!e.scene) return;
      e.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.receiveShadow = true;
          mesh.castShadow = false;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!m) continue;
            if ('color' in m && m.color instanceof THREE.Color) {
              m.color.copy(this.weatherTint);
            }
            if ('fog' in m) {
              (m as THREE.Material & { fog: boolean }).fog = true;
            }
            if ('side' in m) {
              m.side = THREE.FrontSide;
            }
          }
        }
      });
    });

    this.group = this.tiles.group;
    this.setAnchor(anchorLat, anchorLng);

    this.tiles.setCamera(camera);
    this.tiles.setResolutionFromRenderer(camera, renderer);
  }

  /**
   * Aligns the WGS84 ECEF Hong Kong 3D Tileset so that (anchorLat, anchorLng, 0) sits at
   * Three.js origin (0, 0, 0) with +X = East, +Y = Up, -Z = North in exact 1:1 real meters!
   */
  public setAnchor(anchorLat: number, anchorLng: number) {
    const latRad = THREE.MathUtils.degToRad(anchorLat);
    const lngRad = THREE.MathUtils.degToRad(anchorLng);

    WGS84_ELLIPSOID.getEastNorthUpFrame(latRad, lngRad, 0, _enuMatrix);
    const invEnu = _enuMatrix.clone().invert();
    // Convert Z-up ENU to Three.js Y-up (+X East, +Y Up, -Z North)
    const ecefToWorld = _rotXNeg90.clone().multiply(invEnu);

    this.group.matrixAutoUpdate = false;
    this.group.matrix.copy(ecefToWorld);
    this.group.matrixWorldNeedsUpdate = true;
    this.group.updateMatrixWorld(true);
  }

  public setWeatherTint(weather: WeatherTimeMode) {
    if (weather === 'day') this.weatherTint.setHex(0xffffff);
    else if (weather === 'sunset') this.weatherTint.setHex(0xf6cba2);
    else if (weather === 'night') this.weatherTint.setHex(0x4b6387);
    else this.weatherTint.setHex(0x9cb0c4);

    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'color' in m && m.color instanceof THREE.Color) {
            m.color.copy(this.weatherTint);
          }
        }
      }
    });
  }

  public update(camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer) {
    this.tiles.setCamera(camera);
    this.tiles.setResolutionFromRenderer(camera, renderer);
    camera.updateMatrixWorld();
    this.tiles.update();
  }

  public getLoadedTileCount(): number {
    return this.loadedTiles;
  }

  /**
   * Raycasts straight down onto the official Hong Kong Lands Department 3D road/pavement mesh.
   * Rejects roof jumps taller than maxStepUp so cars & pedestrians stay strictly on roads/pavements!
   */
  public sampleGroundHeight(
    x: number,
    z: number,
    referenceY: number,
    maxStepUp = 2.2,
    maxDrop = 16
  ): number | null {
    if (this.group.children.length === 0) return null;
    _rayOrigin.set(x, referenceY + maxStepUp + 1.2, z);
    _rayDir.set(0, -1, 0);
    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.05;
    this.raycaster.far = maxStepUp + maxDrop + 2.0;

    const hits = this.raycaster.intersectObjects(this.group.children, true);
    if (hits.length === 0) return null;

    // Pick the highest surface within our climbable road tolerance
    for (const h of hits) {
      if (h.point.y <= referenceY + maxStepUp) {
        return h.point.y;
      }
    }
    return null;
  }

  /**
   * Wide vertical ground probe used when spawning or teleporting to a new Hong Kong district.
   * Picks the lowest walkable road-level surface (filtering out skyscraper roofs when possible).
   */
  public sampleSpawnRoadHeight(x: number, z: number, approxGroundY: number): number | null {
    if (this.group.children.length === 0) return null;
    _rayOrigin.set(x, approxGroundY + 180, z);
    _rayDir.set(0, -1, 0);
    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.1;
    this.raycaster.far = 360;

    const hits = this.raycaster.intersectObjects(this.group.children, true);
    if (hits.length === 0) return null;

    // Find the surface closest to the expected street/ground elevation (avoids landing on a high podium/roof)
    let bestY = hits[0].point.y;
    let bestDiff = Math.abs(bestY - approxGroundY);
    for (const h of hits) {
      const diff = Math.abs(h.point.y - approxGroundY);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestY = h.point.y;
      }
    }
    // Tiles stream in over time: early on, the only hit at the spawn point
    // may be a skyscraper roof (seen at 72m in Central). Refuse to lock
    // onto a surface far from street level; caller keeps probing until
    // the real road tile arrives.
    if (bestDiff > 12) return null;
    return bestY;
  }

  /**
   * Horizontal collision raycast against real Hong Kong Lands Department buildings & walls.
   */
  public checkForwardWall(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    distance: number
  ): { hit: boolean; distance: number; normalX: number; normalZ: number } {
    if (this.group.children.length === 0) {
      return { hit: false, distance, normalX: 0, normalZ: 0 };
    }
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.0001) return { hit: false, distance, normalX: 0, normalZ: 0 };

    _rayOrigin.set(x, y + 1.25, z);
    _rayDir.set(dirX / len, 0, dirZ / len);
    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.1;
    this.raycaster.far = distance;

    const hits = this.raycaster.intersectObjects(this.group.children, true);
    if (hits.length === 0) {
      return { hit: false, distance, normalX: 0, normalZ: 0 };
    }

    const first = hits[0];
    // Ignore gentle road slopes (normal pointing mostly up)
    if (first.face && first.face.normal.y > 0.65) {
      return { hit: false, distance, normalX: 0, normalZ: 0 };
    }

    return {
      hit: true,
      distance: first.distance,
      normalX: -dirX / len,
      normalZ: -dirZ / len,
    };
  }

  public dispose() {
    this.tiles.dispose();
    this.ktx2Loader.dispose();
  }
}
