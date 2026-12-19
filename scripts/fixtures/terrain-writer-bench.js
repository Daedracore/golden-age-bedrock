// Appended to runtime.js in disposable Bedrock writer benchmark worlds only.
// Reuse the real writers and private runtime state; never import this from the pack.

async function writerBench(mode){
  if(bootstrap||savedSeed()!==undefined)throw Error('Writer test needs a new test world');
  bootstrap=true;
  strictWriter=true;
  const previous=writerMode, previousUniform=uniformDensityCells, previousAxis=hoistedNoiseAxis;
  writerMode=mode.endsWith('reused')?'reused':mode.endsWith('structure')?'structure':mode.endsWith('slabs')?'slabs':'volumes';
  useCache=mode.startsWith('cached-');
  uniformDensityCells=mode.includes('-uniform-');
  hoistedNoiseAxis=mode.includes('-axis-');
  const previousVeins=fastVeins;
  fastVeins=mode.includes('-vein-');
  try{
    const seed=selectSeed('918247736932172523');
    const d=world.getDimension(ID);
    await holdStartArea(d,{x:1,z:1},async()=>{
      const start=system.currentTick;
      const targets=near(1,1,0,0,1);
      await construct(d,targets,900,8);
      const ticks=system.currentTick-start;
      const expected=core()(1,1);
      let checked=0;
      for(let x=0;x<16;x++){
        for(let z=0;z<16;z++)for(let y=0;y<128;y+=2){
          const id=expected[blockIndex(x,y,z)];
          if(![0,1,2,3,7,14,15,16,21,24,56,73,134,135].includes(id))continue;
          const want=names[id]??'air';
          const actual=d.getBlock(point(1,1,x,y,z))?.typeId;
          if(id===0&&actual?.match(/:(?:flowing_)?(?:water|lava)$/))continue;
          if(actual!==(want.includes(':')?want:'minecraft:'+want))throw Error('Writer parity failure: '+[x,y,z,want,actual].join(' '));
          checked++;
        }
        await wait();
      }
      log('WRITER BENCH '+JSON.stringify({mode,seed,ticks,chunks:targets.length,checked}));
    });
  }finally{abandonActive();clearReusableTile();writerMode=previous;strictWriter=false;useCache=true;uniformDensityCells=previousUniform;hoistedNoiseAxis=previousAxis;fastVeins=previousVeins;bootstrap=false;}
}

system.afterEvents.scriptEventReceive.subscribe(event=>{
  if(event.sourceEntity||event.id!=='grlive:writerbench')return;
  system.run(async()=>{
    try{await writerBench(event.message.trim());}
    catch(error){log('ERROR '+error+' '+error.stack);}
  });
});
