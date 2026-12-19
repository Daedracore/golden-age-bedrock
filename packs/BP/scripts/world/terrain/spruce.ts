import type { JavaRandom } from "./java-random.js";

export interface SpruceProfile {
    height: number;
    trunk: number;
    layers: readonly number[];
    radius: number;
    form: "pine" | "tiered";
}

// Two crown silhouettes checked against pw.class and ws.class in the Java Beta 1.7.3 client.
export function spruceProfile(rng: JavaRandom): SpruceProfile {
    const form = rng.nextInt(3) === 0 ? "pine" : "tiered";
    const layers: number[] = [];
    if (form === "pine") {
        const height = 7 + rng.nextInt(5);
        const crown = 3 + rng.nextInt(2);
        const limit = 1 + rng.nextInt(crown + 1);
        let width = 0;
        for (let depth = 0; depth <= crown; depth++) {
            layers.push(width);
            width = width >= 1 && depth === crown - 1 ? width - 1 : Math.min(limit, width + 1);
        }
        return {height,trunk:height-1,layers,radius:Math.max(...layers),form};
    }

    const height = 6 + rng.nextInt(4);
    const crown = height - 1 - rng.nextInt(2);
    const limit = 2 + rng.nextInt(2);
    let width = rng.nextInt(2), threshold = 1, restart = 0;
    for (let depth = 0; depth <= crown; depth++) {
        layers.push(width);
        if (width < threshold) {
            width++;
        } else {
            width = restart;
            threshold = Math.min(limit, threshold + 1);
            restart = 1;
        }
    }
    return {height,trunk:height-rng.nextInt(3),layers,radius:Math.max(...layers),form};
}
