import { Color, Vector3 } from 'three';

export const palettes = [
    {
        id: 'noon',
        grassLight: '#9fcb61',
        grassShade: '#4e8c50',
        sunColor: '#fffcdf',
        skyTop: '#59a5c9',
        skyHorizon: '#b0d3dc',
        cloudLight: '#fff5dd',
        cloudShade: '#819bb2',
        mountainLight: '#cfdddd',
        mountainShade: '#728ba9',
        fogColor: '#779d9d',
        dirt: '#e5cb8e',
        paper: '#ffe3ba',
        ink: '#5787a3',
        sunDir: [-0.76, 1.40, 0.48],
        fogDensity: .0035,
    },
    {
        id: 'afternoon',
        grassLight: '#a6c561',
        grassShade: '#487d55',
        sunColor: '#fff2c5',
        skyTop: '#4b91c3',
        skyHorizon: '#bdcfd4',
        cloudLight: '#fff2cf',
        cloudShade: '#8395af',
        mountainLight: '#dfe0d8',
        mountainShade: '#7482a5',
        fogColor: '#7ca09c',
        dirt: '#dec28a',
        paper: '#ffe2b5',
        ink: '#557c9b',
        sunDir: [-0.96, .91, .50],
        fogDensity: .0039,
    },
    {
        id: 'golden',
        grassLight: '#c1bd55',
        grassShade: '#547951',
        sunColor: '#ffdb91',
        skyTop: '#6389b5',
        skyHorizon: '#e7be9c',
        cloudLight: '#ffe1a3',
        cloudShade: '#a28daa',
        mountainLight: '#f3d7ba',
        mountainShade: '#7b789e',
        fogColor: '#a59b9a',
        dirt: '#e7b772',
        paper: '#ffd39b',
        ink: '#626b97',
        sunDir: [-.98, .43, .46],
        fogDensity: .0046,
    },
    {
        id: 'sunset',
        grassLight: '#b69756',
        grassShade: '#3b675a',
        sunColor: '#f9ab79',
        skyTop: '#586d9c',
        skyHorizon: '#f3ac8b',
        cloudLight: '#ffc49c',
        cloudShade: '#8b7491',
        mountainLight: '#f0bea9',
        mountainShade: '#656989',
        fogColor: '#a78f98',
        dirt: '#cda173',
        paper: '#ffc6a9',
        ink: '#5e6598',
        sunDir: [-.94, .16, .39],
        fogDensity: .0054,
    },
];

export function createPalette() {
    const initial = palettes[0];
    const uniforms = { time: { value: 0 } };
    for (const [key, value] of Object.entries(initial)) {
        if (key === 'id') {
            continue;
        }
        if (key === 'sunDir') {
            uniforms[key] = { value: new Vector3(...value).normalize() };
        } else {
            uniforms[key] = { value: typeof value === 'number' ? value : new Color(value) };
        }
    }

    const targetDir = new Vector3();
    const targetColor = new Color();
    let target = initial;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    function select(id) {
        target = palettes.find((palette) => palette.id === id) ?? target;
    }

    let valleyFog = initial.fogDensity;

    function update(dt, elevation = 0) {
        const rate = reducedMotion ? 1 : 1 - Math.exp(-dt * 7);
        for (const [key, value] of Object.entries(target)) {
            if (key === 'id') {
                continue;
            }
            if (key === 'sunDir') {
                targetDir.set(...value).normalize();
                uniforms[key].value.lerp(targetDir, rate).normalize();
            } else if (key === 'fogDensity') {
                valleyFog += (value - valleyFog) * rate;
                const aboveValley = Math.min(1, Math.max(0, (elevation - 28) / 72));
                uniforms.fogDensity.value = valleyFog * (1 - aboveValley * .79);
            } else if (typeof value === 'number') {
                uniforms[key].value += (value - uniforms[key].value) * rate;
            } else {
                uniforms[key].value.lerp(targetColor.set(value), rate);
            }
        }
    }

    return { uniforms, select, update };
}
