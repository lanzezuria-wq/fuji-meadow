import { Box3, DoubleSide, MeshBasicMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPreviewRig } from './traveler-preview-rig.js';
import { classifySkirtSurface, createSkirtCoverage } from './traveler-skirt.js';

const loader = new GLTFLoader();

function paintAlbedo(source, light, coverage, denim) {
    if (!source.map) {
        throw new Error('The traveler preview requires an albedo map.');
    }
    source.map.anisotropy = 4;
    const material = new MeshBasicMaterial({
        map: source.map,
        color: source.color,
        side: DoubleSide,
        opacity: .106,
    });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.dayColor = light.sunColor;
        shader.uniforms.dayDirection = light.sunDir;
        shader.uniforms.skirtPlane = coverage.skirtPlane;
        shader.uniforms.skirtCoverage = coverage.skirtCoverage;
        shader.uniforms.denimLining = { value: Number(denim) };
        shader.vertexShader = `
            attribute float skirtSurface;
            uniform vec4 skirtPlane;
            varying float legSurface;
            varying float legAboveHem;
            varying vec3 travelerNormal;
            ${shader.vertexShader.replace('#include <defaultnormal_vertex>', `
                #include <defaultnormal_vertex>
                travelerNormal = inverseTransformDirection(transformedNormal, viewMatrix);
            `).replace('#include <skinning_vertex>', `
                #include <skinning_vertex>
                legSurface = max(0.0, skirtSurface);
                legAboveHem = dot(skirtPlane, vec4(transformed, 1.0));
            `)}
        `;
        shader.fragmentShader = `
            uniform vec3 dayColor;
            uniform vec3 dayDirection;
            uniform float skirtCoverage;
            uniform float denimLining;
            varying float legSurface;
            varying float legAboveHem;
            varying vec3 travelerNormal;
            ${shader.fragmentShader.replace('#include <opaque_fragment>', `
                // The denim scan contains interior back faces inside the skirt shell.
                bool insideDenim = denimLining > 0.5 && !gl_FrontFacing && legAboveHem < 0.18;
                if (skirtCoverage > 0.5 && legAboveHem > 0.0 && (legSurface > 0.5 || insideDenim)) {
                    discard;
                }
                vec3 normal = normalize(travelerNormal) * (gl_FrontFacing ? 1.0 : -1.0);
                float lit = smoothstep(-.60, .80, dot(normal, normalize(dayDirection)));
                vec3 tint = mix(vec3(1.0), dayColor, .18);
                gl_FragColor = vec4(outgoingLight * tint * mix(.86, 1.09, lit), diffuseColor.a);
            `)}
        `;
    };
    return material;
}

export async function loadTravelerPreview(look, light) {
    const filename = `${look}-preview.glb`;
    const url = globalThis.fujiTravelerAssets?.[filename]
        ?? new URL(`travelers/${filename}`, document.baseURI).href;
    const model = await loader.loadAsync(url);
    const bounds = new Box3().setFromObject(model.scene);
    const height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height < .5 || height > 2.5) {
        throw new Error(`Unexpected dimensions for ${look}`);
    }
    const coverage = createSkirtCoverage();
    const geometries = [];
    const paint = new Map();
    model.scene.traverse((part) => {
        if (!part.isMesh) {
            return;
        }
        const geometry = part.geometry.applyMatrix4(part.matrixWorld);
        geometry.translate(0, -bounds.min.y, 0);
        const bindArms = part.material.name !== 'head';
        if (bindArms && part.material.map) {
            classifySkirtSurface(geometry, part.material.map);
        }
        if (!paint.has(part.material)) {
            paint.set(part.material, paintAlbedo(part.material, light, coverage, look === 'gingham' && bindArms));
        }
        const material = paint.get(part.material);
        material.vertexColors = geometry.hasAttribute('color');
        geometries.push({ geometry, material, bindArms });
    });
    return createPreviewRig(look, geometries, height, coverage);
}
