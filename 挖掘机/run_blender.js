const { spawn } = require('child_process');
const path = require('path');

const blender = process.env.LOCALAPPDATA + '\\Microsoft\\WindowsApps\\blender-launcher.exe';
const script = 'f:\\挖掘机\\build_world.py';
const args = ['--background', '--python', script];

console.log('Running:', blender, args.join(' '));
console.log('---');

const proc = spawn(blender, args, { 
  stdio: ['ignore', 'pipe', 'pipe'],
  maxBuffer: 50 * 1024 * 1024
});

let stdout = '', stderr = '';
proc.stdout.on('data', d => { stdout += d.toString(); });
proc.stderr.on('data', d => { stderr += d.toString(); });

proc.on('close', code => {
  console.log('Exit code:', code);
  console.log('=== STDOUT ===');
  console.log(stdout.slice(-3000));
  console.log('=== STDERR ===');
  console.log(stderr.slice(-3000));
});

proc.on('error', e => console.error('ERROR:', e.message));
