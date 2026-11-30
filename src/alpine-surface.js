// CPU interpolation uses the same snow channel and 0.55 threshold as boot contacts.
export const alpineSurfaceShader = /* glsl */ `
    varying vec3 trailData;
    uniform vec3 cloudLight;
    uniform vec3 cloudShade;

    vec3 alpineSurface(vec3 meadow, vec3 loam, vec2 p, float broad, float marks, float grain) {
        float treeline = smoothstep(20.0, 78.0, world.y) * smoothstep(262.0, 423.0, -p.y);
        float scree = smoothstep(.20, .68, treeline + .32 * (broad - .5) + .14 * (marks - .5));
        vec2 strataUv = vec2(.33 * p.x + .15 * p.y, (.31 * p.x - .74 * p.y) * 2.1);
        float seam = texture2D(brush, strataUv / 14.0 + .12 * marks).r;
        float flecks = texture2D(brush, p * vec2(1.54, 2.21)).r;
        float split = smoothstep(.52, .71, seam + .12 * (grain - .48));
        vec3 lichen = mix(grassShade * vec3(.94, .79, .60), dirt * vec3(.68, .62, .48), broad);
        vec3 slate = mix(vec3(.095, .11, .14), vec3(.31, .28, .26), marks * .57 + broad * .43);
        slate *= .80 + .27 * grain + .23 * split;
        vec3 warmLedge = mix(slate, vec3(.38, .32, .25), .42 * split * smoothstep(.35, .63, flecks));
        vec3 color = mix(meadow, mix(lichen, warmLedge, .44 + .53 * treeline), scree);

        float width = 1.65 + .23 * sin(p.y * .07) + .13 * sin(p.y * .21);
        float ends = smoothstep(-740.0, -735.0, p.y) * (1.0 - smoothstep(-37.0, -33.0, p.y));
        float distanceToPath = abs(trailData.x) + (marks - .5) * .74 + (grain - .5) * .29;
        float road = (1.0 - smoothstep(width - .37, width + .38, distanceToPath)) * ends;
        vec3 tread = mix(loam, vec3(.41, .33, .25) * (.79 + .57 * grain), .75 * treeline);
        float chips = smoothstep(.57, .71, flecks) * smoothstep(.25, .92, distanceToPath / width);
        tread = mix(tread, slate * 1.34, chips * (.24 + .38 * scree));
        color = mix(color, tread, road);

        float snowy = smoothstep(.405, .695, trailData.y);
        vec3 blueSnow = mix(cloudShade, vec3(.40, .52, .68), .42);
        vec3 litSnow = mix(cloudLight, vec3(.91, .94, .98), .79);
        float wind = texture2D(brush, vec2(p.x * .19 + p.y * .07, p.y * .91) / 3.6).r;
        float roll = clamp(.54 + .39 * dot(normalize(slopeNormal), sunDir)
            + (broad - .5) * .60 + (wind - .5) * .24, 0.0, 1.0);
        vec3 snow = mix(blueSnow, litSnow, roll) * (.94 + .11 * grain);
        return mix(color, snow, snowy);
    }
`;
