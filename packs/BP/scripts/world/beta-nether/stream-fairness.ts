/** Rotate among active players that actually have unfinished terrain. */
export function nextStreamRequest<P extends { readonly id: string }, T>(
    players: readonly P[],
    afterId: string | undefined,
    requestFor: (player: P) => T | undefined,
): { player: P; request: T } | undefined {
    const ordered = [...players].sort((a, b) => a.id === b.id ? 0 : a.id < b.id ? -1 : 1);
    const first = afterId === undefined ? 0 : ordered.findIndex(({ id }) => id > afterId);
    const start = Math.max(0, first);
    for (let offset = 0; offset < ordered.length; offset++) {
        const player = ordered[(start + offset) % ordered.length];
        const request = requestFor(player);
        if (request !== undefined) return { player, request };
    }
    return undefined;
}
