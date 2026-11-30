import * as THREE from 'three';
import { createLayout } from './layout.js';
import { createBrush } from './brush.js';
import { createPalette, palettes } from './palette.js';
import { createTerrain } from './terrain.js';
import { createGrass } from './grass.js';
import { createBackdrop } from './backdrop.js';
import { createProps } from './props.js';
import { createHiker } from './hiker.js';
import { createFinish } from './finish.js';
import { createWalk } from './walk.js';
import { createBootContact } from './boot-contact.js';
import { ROUTE_POINTS } from './alpine-route.js';
import { createBroom } from './broom.js';
import { createWoodland } from './woodland.js';
import { createFarmland } from './farmland.js';
import { createGrassContact } from './grass-contact.js';
import './style.css';

const canvas = document.querySelector('#view');
const status = document.querySelector('#status');
const buttons = Array.from(document.querySelectorAll('[data-time]'));
const travelerButtons = document.querySelectorAll('[data-traveler]');
const inspectButton = document.querySelector('#inspect-traveler');
const inspectionHint = document.querySelector('#inspection-hint');
const broomButton = document.querySelector('#broom');
const flightHint = document.querySelector('#flight-hint');
const touchFlightControls = document.querySelectorAll('[data-flight]');
const parameters = new URLSearchParams(location.search);

async function start() {
    const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false });
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(new THREE.Color('#81aec7'), .59);
    renderer.info.autoReset = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, 1, .06, 2900);
    const layout = createLayout();
    const brush = createBrush();
    const light = createPalette();
    const uniforms = light.uniforms;
    const farm = createFarmland();
    uniforms.farmSurface = { value: farm.texture };
    uniforms.farmBounds = { value: farm.bounds };
    uniforms.hikerRoot = { value: new THREE.Vector2() };
    const finish = createFinish(renderer, uniforms, camera, parameters.get('debug') === 'ids');
    const broom = createBroom(uniforms);
    const hiker = createHiker(scene, uniforms, broom.riderContacts, layout.heightAt);
    uniforms.walker = { value: hiker.group.position };
    hiker.group.add(broom.group);
    const boots = createBootContact(scene, layout, uniforms);
    const walk = createWalk(canvas, layout, hiker, camera, broom, onShortcut, updateFlightControls, boots);
    const props = createProps(scene, layout, uniforms);
    createWoodland(scene, layout, { ...uniforms, brush: { value: brush } });
    const contact = createGrassContact(layout);
    const grass = createGrass(scene, layout, brush, { ...uniforms, ...contact.uniforms });
    createTerrain(scene, layout, brush, uniforms);
    await Promise.all([
        createBackdrop(scene, uniforms),
        hiker.loadPreviews(),
    ]);

    function select(id) {
        light.select(id);
        for (const button of buttons) {
            button.setAttribute('aria-pressed', String(button.dataset.time === id));
        }
    }

    function onShortcut(key) {
        const index = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(key);
        if (index >= 0) {
            select(palettes[index].id);
        }
        if (key === 'KeyR') {
            walk.reset();
        }
    }

    function resize() {
        const { clientWidth, clientHeight } = canvas;
        camera.aspect = clientWidth / Math.max(1, clientHeight);
        camera.fov = camera.aspect < 1 ? 57 : 48;
        camera.updateProjectionMatrix();
        finish.resize(Math.max(1, clientWidth), Math.max(1, clientHeight));
    }

    for (const button of buttons) {
        button.addEventListener('click', () => select(button.dataset.time));
    }
    for (const button of travelerButtons) {
        button.addEventListener('click', () => {
            const id = button.dataset.traveler;
            if (hiker.selectLook(id)) {
                for (const choice of travelerButtons) {
                    choice.setAttribute('aria-pressed', String(choice.dataset.traveler === id));
                }
            }
        });
    }
    broomButton.addEventListener('click', () => walk.toggleFlight());
    inspectButton.addEventListener('click', () => {
        const inspecting = walk.toggleInspection();
        inspectButton.textContent = inspecting ? '返回漫步' : '查看细节';
        inspectButton.setAttribute('aria-pressed', String(inspecting));
        inspectionHint.hidden = !inspecting;
        broomButton.disabled = inspecting;
    });
    document.querySelector('#return').addEventListener('click', () => walk.reset());
    function enterLakeshore() {
        walk.place(4, -33, -.40, .08);
    }

    document.querySelector('#shore').addEventListener('click', enterLakeshore);
    enterLakeshore();
    select('afternoon');
    window.addEventListener('resize', resize);
    resize();
    status.hidden = true;
    canvas.dataset.ready = 'yes';
    canvas.addEventListener('webglcontextlost', () => {
        status.textContent = '画面连接中断。重新载入页面可继续。';
        status.hidden = false;
    });

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let previous = performance.now();
    let time = 0;
    const look = new THREE.Vector3();
    const view = { x: 0, z: -1, halfAngle: Math.PI / 4 };
    function updateVisibleGrass() {
        camera.getWorldDirection(look);
        const planar = Math.hypot(look.x, look.z);
        view.x = look.x / planar;
        view.z = look.z / planar;
        const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov * .5));
        view.halfAngle = Math.atan2(tangent * camera.aspect, planar - Math.abs(look.y) * tangent);
        grass.update(camera.position.x, camera.position.z, view);
    }

    if (parameters.has('debug')) {
        const shaderErrors = [];
        renderer.debug.onShaderError = (context, program, vertex, fragment) => {
            const error = [
                context.getProgramInfoLog(program),
                context.getShaderInfoLog(vertex),
                context.getShaderInfoLog(fragment),
            ].filter(Boolean).join('\n');
            shaderErrors.push(error);
            console.error(error);
        };
        function captureAt(eye, aim, fov, showTraveler) {
            const position = camera.position.clone();
            const rotation = camera.quaternion.clone();
            const originalFov = camera.fov;
            const visible = hiker.group.visible;
            hiker.group.visible = showTraveler;
            try {
                camera.position.copy(eye);
                camera.lookAt(aim);
                camera.fov = fov;
                camera.updateProjectionMatrix();
                updateVisibleGrass();
                finish.render(scene);
                return canvas.toDataURL('image/png');
            } finally {
                camera.position.copy(position);
                camera.quaternion.copy(rotation);
                camera.fov = originalFov;
                camera.updateProjectionMatrix();
                hiker.group.visible = visible;
                updateVisibleGrass();
            }
        }
        window.meadow = {
            place: walk.place,
            traveler: hiker.currentLook,
            travelerPreview: hiker.hasPreview,
            showingTravelerPreview: hiker.showingPreview,
            ridingPose: hiker.ridingPose,
            inspecting: walk.inspecting,
            stations: ROUTE_POINTS,
            ground: (x, z) => layout.heightAt(x, z),
            depth: (x, z) => layout.waterSurfaceAt(x, z) - layout.heightAt(x, z),
            snow: (x, z) => layout.isSnow(x, z),
            contacts: boots.stats,
            // Fixed simulation steps let repeatable traversals use the same input controller as play.
            tick: (dt) => {
                time += dt;
                walk.update(dt, time);
            },
            landscape: (eye, aim, fov = 48) => captureAt(
                new THREE.Vector3(...eye), new THREE.Vector3(...aim), fov, false,
            ),
            portrait: (frame = 'full') => {
                if (frame === 'walk') {
                    const eye = hiker.group.localToWorld(new THREE.Vector3(2.25, 1.08, -2.50));
                    const aim = hiker.group.localToWorld(new THREE.Vector3(0, .81, 0));
                    return captureAt(eye, aim, 36, true);
                }
                if (frame === 'ride' || frame === 'ride-side') {
                    const side = frame === 'ride-side';
                    const eye = hiker.group.localToWorld(new THREE.Vector3(-3.15, 1.43, side ? -.55 : -2.15));
                    const aim = hiker.group.localToWorld(new THREE.Vector3(0, .92, .10));
                    return captureAt(eye, aim, 38, true);
                }
                const close = frame === 'face';
                const eye = hiker.group.localToWorld(new THREE.Vector3(.19, close ? 1.56 : 1.04, close ? -.67 : -2.82));
                const aim = hiker.group.localToWorld(new THREE.Vector3(0, close ? 1.47 : .83, 0));
                return captureAt(eye, aim, close ? 32 : 40, true);
            },
            position: () => walk.position.toArray(),
            flying: () => walk.flying(),
            riderYaw: () => hiker.group.rotation.y,
            camera: () => camera.position.toArray(),
            heading: () => camera.getWorldDirection(new THREE.Vector3()).toArray(),
            render: () => ({ ...renderer.info.render }),
            size: () => [canvas.width, canvas.height],
            readIds: () => finish.readIds(),
            shaderErrors: () => [...shaderErrors],
            capture: () => {
                finish.render(scene);
                return canvas.toDataURL('image/png');
            },
        };
    }
    renderer.setAnimationLoop((now) => {
        const dt = Math.min(.065, Math.max(0, (now - previous) / 1000));
        previous = now;
        time += dt;
        uniforms.time.value = reducedMotion ? 0 : time;
        light.update(dt, camera.position.y);
        walk.update(dt, time);
        contact.update(dt, walk.position, walk.flying(), hiker, broom, reducedMotion);
        const shadowX = walk.flying() ? 9999 : walk.position.x;
        uniforms.hikerRoot.value.set(shadowX, walk.position.z);
        updateVisibleGrass();
        props.update(reducedMotion ? 0 : dt);
        renderer.info.reset();
        finish.render(scene);
    });
}

function updateFlightControls(flying) {
    inspectButton.disabled = flying;
    broomButton.textContent = flying ? '收起扫帚' : '召唤扫帚';
    broomButton.setAttribute('aria-pressed', String(flying));
    flightHint.hidden = !flying;
    document.body.dataset.flight = String(flying);
    for (const control of touchFlightControls) {
        control.hidden = !flying;
    }
}

start().catch((error) => {
    console.error(error);
    status.textContent = '草甸加载失败。请在支持 WebGL 2 的 Chrome 中重试。';
    status.hidden = false;
});
