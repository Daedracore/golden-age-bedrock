export const SURFACE_Y = 40;
export type WritePhase = "full" | "surface" | "below" | "faces" | "infill";
export type StreamIntent = "full" | "surface";
export interface StreamPriority {
    intent: StreamIntent;
    rank: number;
}

export function verticalBand(phase: WritePhase): { from: number; to: number } {
    if (phase === "surface" || phase === "faces") return {from:SURFACE_Y,to:128};
    if (phase === "below") return {from:0,to:SURFACE_Y};
    return {from:0,to:128};
}

export function streamIntent(dx: number,dz: number,vx: number,vz: number): StreamPriority {
    const ring=Math.max(Math.abs(dx),Math.abs(dz));
    const forward=dx*vx+dz*vz;
    const lateral=Math.abs(dx*vz-dz*vx);
    const distance=dx*dx+dz*dz;
    if(ring<=1||(ring===2&&forward>0&&lateral<=1))
        return {intent:"full",rank:ring*48+distance-forward};
    const penalty=forward>0?0:36;
    if(ring===2&&vx===0&&vz===0)return {intent:"full",rank:120+distance};
    return {intent:"surface",rank:168+ring*22+penalty+lateral*5-forward*3};
}

export function cameraPriorityRank(priority: StreamPriority,dx: number,dz: number,lookX: number,lookZ: number): number {
    if(priority.intent==="full")return priority.rank;
    const eyeLength=lookX*lookX+lookZ*lookZ;
    if(eyeLength<.065)return priority.rank;
    const forward=dx*lookX+dz*lookZ;
    if(forward<=0)return priority.rank+135;
    const aligned=forward*forward/((dx*dx+dz*dz)*eyeLength);
    return Math.max(183,priority.rank+Math.round(88-177*aligned));
}
