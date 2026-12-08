import { emitKeypressEvents } from 'node:readline';
import { hashPassword } from '../lib/auth.mjs';
import { randomBytes } from 'node:crypto';

if (!process.stdin.isTTY) { console.error('Esegui questo comando in un terminale interattivo.');process.exit(1); }
process.stdout.write('Nuova password amministratore (non verrà mostrata): ');
emitKeypressEvents(process.stdin);process.stdin.setRawMode(true);process.stdin.resume();let value='';
process.stdin.on('keypress',(_,key)=>{
  if(key.ctrl && key.name==='c')process.exit(130);
  if(key.name==='backspace'){value=value.slice(0,-1);return;}
  if(key.name==='return'){
    process.stdin.setRawMode(false);process.stdin.pause();
    if(value.length<12){console.error('\nUsa almeno 12 caratteri.');process.exit(1);}
    console.log(`\nADMIN_PASSWORD_HASH=${hashPassword(value)}\nADMIN_SESSION_SECRET=${randomBytes(48).toString('base64url')}`);process.exit(0);
  }
  if(!key.ctrl && !key.meta && key.sequence?.length===1)value+=key.sequence;
});
