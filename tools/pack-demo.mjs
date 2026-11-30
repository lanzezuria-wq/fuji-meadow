import { readFile, readdir, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

const dist = new URL('../dist/', import.meta.url);
const skyDirectory = new URL('sky/', dist);
const scriptTag = /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g;
const styleTag = /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g;

async function gatherSky() {
    const files = (await readdir(skyDirectory)).sort();
    const assets = {};
    for (const file of files) {
        const suffix = extname(file);
        if (suffix !== '.png' && suffix !== '.json') {
            continue;
        }
        const bytes = await readFile(new URL(file, skyDirectory));
        const type = suffix === '.png' ? 'image/png' : 'application/json';
        assets[file] = `data:${type};base64,${bytes.toString('base64')}`;
    }
    return assets;
}

async function gatherTravelers() {
    const lookNames = ['gingham-preview.glb', 'cardigan-preview.glb'];
    const assets = {};
    for (const file of lookNames) {
        const bytes = await readFile(new URL(`travelers/${file}`, dist));
        assets[file] = `data:application/octet-stream;base64,${bytes.toString('base64')}`;
    }
    return assets;
}

async function pack() {
    const html = await readFile(new URL('index.html', dist), 'utf8');
    const scripts = [...html.matchAll(scriptTag)];
    const styles = [...html.matchAll(styleTag)];
    if (scripts.length !== 1 || styles.length !== 1 || html.includes('rel="modulepreload"')) {
        throw new Error('The offline build requires one script and one stylesheet.');
    }
    const sources = await Promise.all([
        readFile(new URL(scripts[0][1], dist), 'utf8'),
        readFile(new URL(styles[0][1], dist), 'utf8'),
        gatherSky(),
        gatherTravelers(),
        readFile(new URL('../node_modules/three/LICENSE', import.meta.url), 'utf8'),
    ]);
    const [script, style, sky, travelers, notice] = sources;
    const bundle = [
        `globalThis.fujiSkyAssets = ${JSON.stringify(sky)};`,
        `globalThis.fujiTravelerAssets = ${JSON.stringify(travelers)};`,
        script,
    ].join('\n');
    const packed = html
        .replace(scripts[0][0], () => `<script type="module">${bundle.replace(/<\/script/gi, '<\\/script')}</script>`)
        .replace(styles[0][0], () => `<style>${style}</style>`)
        .replace('</head>', () => `<!--\n${notice}-->\n    </head>`);
    await writeFile(new URL('富士山草甸.html', dist), packed);
    console.log('Offline demo: dist/富士山草甸.html');
}

await pack();
