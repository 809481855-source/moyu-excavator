const { spawn } = require('child_process');
const fs = require('fs');

const blender = 'C:\\Program Files\\WindowsApps\\BlenderFoundation.Blender_5.3.0.0_x64__ppwjx1n5r4v9t\\Blender\\blender.exe';
const script = 'f:\\挖掘机\\build_world.py';

fs.mkdirSync('f:\\output', { recursive: true });

console.log('🚀 启动 Blender 5.3.0 (headless)');
console.log('   Exe:', blender);
console.log('   Script:', script);

const startT = Date.now();
const proc = spawn(blender, ['--background', '--python', script], {
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true
});

let out = '', err = '';
proc.stdout.on('data', d => { out += d.toString('utf8'); });
proc.stderr.on('data', d => { err += d.toString('utf8'); });

proc.on('close', code => {
  const elapsed = ((Date.now()-startT)/1000).toFixed(1);
  console.log(`\n✅ Exit=${code}, ${elapsed}s`);
  
  // 保存日志
  fs.writeFileSync('f:\\output\\blender.log', 'STDOUT:\n'+out+'\n\nSTDERR:\n'+err, 'utf8');
  
  // 打印关键部分
  const lines = (out+err).split(/\n/);
  const important = lines.filter(l => 
    l.includes('=') || l.includes('✅') || l.includes('💾') || 
    l.includes('🎨') || l.includes('Done') || l.includes('Error') || 
    l.includes('Traceback') || l.includes('Error')
  );
  console.log('\n--- 关键日志 ---');
  console.log(important.slice(-20).join('\n'));
  
  console.log('\n=== 输出文件 ===');
  for (const f of ['scene.blend','scene_preview.png','scene_topdown.png','excavator_closeup.png']) {
    const p = 'f:\\output\\'+f;
    if (fs.existsSync(p)) {
      console.log(`  ✅ ${f}: ${(fs.statSync(p).size/1024).toFixed(1)} KB`);
    } else console.log(`  ❌ ${f}`);
  }
});

proc.on('error', e => { console.error('ERROR:', e.message); process.exit(1); });

const timer = setInterval(() => {
  const s = Math.floor((Date.now()-startT)/1000);
  process.stdout.write(`\r⏳ ${s}s ...`);
  if (s > 540) { proc.kill(); clearInterval(timer); console.log('\n💀 超时'); }
}, 30000);
