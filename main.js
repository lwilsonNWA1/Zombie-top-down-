// Zombie Survival – top-down shooter with dual virtual sticks for mobile
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const finalScoreEl = document.getElementById('finalScore');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const livesEl = document.getElementById('lives');

let best = Number(localStorage.getItem('zs_best')||0);
bestEl.textContent = String(best);

const DPR = Math.min(2, window.devicePixelRatio || 1);
function resizeCanvas(){
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.floor(rect.width * DPR);
  canvas.height = Math.floor(rect.height * DPR);
  ctx.imageSmoothingEnabled = false; // keep pixel art sharp
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// Load images
const assets = {};
const toLoad = [
  ['player','assets/player.png'],
  ['zombie','assets/zombie.png'],
  ['bullet','assets/bullet.png'],
  ['tile','assets/tile.png']
];
let loaded=0;
function loadAll(cb){
  toLoad.forEach(([k,src])=>{
    const img = new Image();
    img.onload=()=>{ assets[k]=img; if(++loaded===toLoad.length) cb(); };
    img.src = src + '?v=' + Date.now();
  });
}

const state = {
  running:false, gameOver:false,
  score:0, lives:1,
  player: { x:0, y:0, speed:180, angle:0, fireCooldown:0 },
  bullets: [], // {x,y,vx,vy,life}
  zombies: [], // {x,y,speed}
  spawnTimer: 0,
  t: 0,
  aim: {x:0,y:0,active:false}, // desktop mouse aim
};

// Mobile virtual sticks
const sticks = {
  left: { id:null, active:false, cx:0, cy:0, x:0, y:0, rBase:60, rKnob:30, vx:0, vy:0 },
  right: { id:null, active:false, cx:0, cy:0, x:0, y:0, rBase:60, rKnob:30, vx:0, vy:0 },
};
function startSticks(){
  function touchStart(e){
    for (const t of e.changedTouches){
      const x=t.clientX, y=t.clientY;
      const rect=canvas.getBoundingClientRect();
      const normX = x - rect.left, normY = y - rect.top;
      if (normX < rect.width/2 && !sticks.left.active){
        sticks.left.active=true; sticks.left.id=t.identifier; sticks.left.cx=normX; sticks.left.cy=normY; sticks.left.x=normX; sticks.left.y=normY;
      } else if (!sticks.right.active){
        sticks.right.active=true; sticks.right.id=t.identifier; sticks.right.cx=normX; sticks.right.cy=normY; sticks.right.x=normX; sticks.right.y=normY;
      }
    }
  }
  function touchMove(e){
    for (const t of e.changedTouches){
      const rect=canvas.getBoundingClientRect();
      const x=t.clientX - rect.left, y=t.clientY - rect.top;
      if (t.identifier===sticks.left.id){ sticks.left.x=x; sticks.left.y=y; }
      if (t.identifier===sticks.right.id){ sticks.right.x=x; sticks.right.y=y; }
    }
  }
  function touchEnd(e){
    for (const t of e.changedTouches){
      if (t.identifier===sticks.left.id){ sticks.left.active=false; sticks.left.id=null; sticks.left.vx=0; sticks.left.vy=0; }
      if (t.identifier===sticks.right.id){ sticks.right.active=false; sticks.right.id=null; }
    }
  }
  canvas.addEventListener('touchstart', touchStart, {passive:false});
  canvas.addEventListener('touchmove', touchMove, {passive:false});
  canvas.addEventListener('touchend', touchEnd, {passive:false});
  canvas.addEventListener('touchcancel', touchEnd, {passive:false});
}
startSticks();

// Desktop mouse aim + shoot
let mouseDown=false, mouseX=0, mouseY=0;
canvas.addEventListener('mousedown', (e)=>{ mouseDown=true; });
window.addEventListener('mouseup', ()=>{ mouseDown=false; });
canvas.addEventListener('mousemove', (e)=>{
  const rect=canvas.getBoundingClientRect();
  mouseX = (e.clientX - rect.left) * DPR;
  mouseY = (e.clientY - rect.top) * DPR;
  state.aim.x = mouseX; state.aim.y=mouseY; state.aim.active=true;
});

window.addEventListener('keydown', (e)=>{
  if (e.key===' '){ mouseDown=true; }
});
window.addEventListener('keyup', (e)=>{
  if (e.key===' '){ mouseDown=false; }
});

function startGame(){
  state.running=true; state.gameOver=false;
  state.score=0; state.lives=1; state.zombies.length=0; state.bullets.length=0;
  state.t=0; state.spawnTimer=0;
  state.player.x = canvas.width/2;
  state.player.y = canvas.height/2;
  state.player.fireCooldown=0;
  overlay.classList.remove('active');
  loop(performance.now());
}

function endGame(){
  state.running=false; state.gameOver=true;
  const final = Math.floor(state.score);
  finalScoreEl.textContent = String(final);
  if (final>best){ best=final; localStorage.setItem('zs_best', String(best)); bestEl.textContent = String(best); }
  overlay.classList.add('active');
}

function spawnZombie(){
  const margin = 40*DPR;
  const side = Math.floor(Math.random()*4);
  let x,y;
  if (side===0){ x = Math.random()*canvas.width; y = -margin; }
  else if (side===1){ x = canvas.width+margin; y = Math.random()*canvas.height; }
  else if (side===2){ x = Math.random()*canvas.width; y = canvas.height+margin; }
  else { x = -margin; y = Math.random()*canvas.height; }
  const speed = 50 + Math.random()*30 + state.t*0.02; // scales over time
  state.zombies.push({x,y,speed});
}

function fireBullet(angle){
  const speed = 360;
  const vx = Math.cos(angle)*speed;
  const vy = Math.sin(angle)*speed;
  state.bullets.push({x:state.player.x, y:state.player.y, vx, vy, life:1.2});
}

function update(dt){
  state.t += dt;
  // Spawn
  state.spawnTimer -= dt;
  if (state.spawnTimer<=0){
    spawnZombie();
    state.spawnTimer = Math.max(0.2, 1.1 - state.t*0.02); // spawn faster over time
  }

  // Movement input
  let mvx=0, mvy=0;
  // keyboard
  if (keys['KeyW']||keys['ArrowUp']) mvy -= 1;
  if (keys['KeyS']||keys['ArrowDown']) mvy += 1;
  if (keys['KeyA']||keys['ArrowLeft']) mvx -= 1;
  if (keys['KeyD']||keys['ArrowRight']) mvx += 1;
  // left stick
  if (sticks.left.active){
    const dx = (sticks.left.x - sticks.left.cx);
    const dy = (sticks.left.y - sticks.left.cy);
    const len = Math.hypot(dx,dy);
    const max = 60; // px
    const nx = len>0 ? dx/len : 0;
    const ny = len>0 ? dy/len : 0;
    const mag = Math.min(1, len/max);
    mvx += nx*mag;
    mvy += ny*mag;
  }
  // move
  const len = Math.hypot(mvx,mvy);
  if (len>0){ mvx/=len; mvy/=len; }
  state.player.x += mvx * state.player.speed * dt * DPR;
  state.player.y += mvy * state.player.speed * dt * DPR;
  // clamp
  state.player.x = Math.max(0, Math.min(canvas.width, state.player.x));
  state.player.y = Math.max(0, Math.min(canvas.height, state.player.y));

  // Aim
  let aimAngle = state.player.angle;
  let aimActive = false;
  if (sticks.right.active){
    const dx = (sticks.right.x - sticks.right.cx);
    const dy = (sticks.right.y - sticks.right.cy);
    const len = Math.hypot(dx,dy);
    if (len>10){
      aimAngle = Math.atan2(dy, dx);
      aimActive = true;
    }
  } else if (state.aim.active){
    const dx = state.aim.x - state.player.x;
    const dy = state.aim.y - state.player.y;
    aimAngle = Math.atan2(dy, dx);
    aimActive = mouseDown;
  }
  state.player.angle = aimAngle;

  // Shooting
  state.player.fireCooldown -= dt;
  const wantShoot = aimActive || sticks.right.active && Math.hypot(sticks.right.x-sticks.right.cx, sticks.right.y-sticks.right.cy) > 14;
  if (wantShoot && state.player.fireCooldown<=0){
    fireBullet(aimAngle);
    state.player.fireCooldown = 0.18; // fire rate
  }

  // Bullets
  for (let i=state.bullets.length-1; i>=0; i--){
    const b = state.bullets[i];
    b.x += b.vx * dt * DPR;
    b.y += b.vy * dt * DPR;
    b.life -= dt;
    if (b.life<=0 || b.x< -20 || b.x>canvas.width+20 || b.y< -20 || b.y>canvas.height+20){
      state.bullets.splice(i,1);
    }
  }

  // Zombies
  for (let i=state.zombies.length-1; i>=0; i--){
    const z = state.zombies[i];
    const dx = state.player.x - z.x;
    const dy = state.player.y - z.y;
    const a = Math.atan2(dy, dx);
    z.x += Math.cos(a)*z.speed*dt*DPR;
    z.y += Math.sin(a)*z.speed*dt*DPR;

    // collision with player
    const pr = 14*DPR, zr = 14*DPR;
    if ( (dx*dx + dy*dy) < (pr+zr)*(pr+zr) ){
      // hit
      state.lives -= 1; livesEl.textContent = String(state.lives);
      endGame();
      break;
    }
  }

  // Bullet vs Zombie collision
  for (let i=state.bullets.length-1; i>=0; i--){
    const b=state.bullets[i];
    for (let j=state.zombies.length-1; j>=0; j--){
      const z=state.zombies[j];
      const dx = z.x - b.x;
      const dy = z.y - b.y;
      const rr = (12*DPR)*(12*DPR);
      if (dx*dx + dy*dy < rr){
        // kill
        state.zombies.splice(j,1);
        state.bullets.splice(i,1);
        state.score += 1;
        scoreEl.textContent = String(state.score);
        break;
      }
    }
  }
}

function draw(){
  // background tiles
  const tile = assets.tile;
  const tw = tile.width, th = tile.height;
  for (let y=0; y<canvas.height; y+=th){
    for (let x=0; x<canvas.width; x+=tw){
      ctx.drawImage(tile, x, y);
    }
  }

  // draw bullets
  const bImg = assets.bullet;
  for (const b of state.bullets){
    const size = 12; // upscale bullet PNG a bit
    ctx.drawImage(bImg, b.x - size/2, b.y - size/2, size, size);
  }

  // draw zombies
  const zImg = assets.zombie;
  const zSize = 36;
  for (const z of state.zombies){
    ctx.save();
    ctx.translate(z.x, z.y);
    ctx.drawImage(zImg, -zSize/2, -zSize/2, zSize, zSize);
    ctx.restore();
  }

  // draw player, rotate towards angle
  const pImg = assets.player;
  const pSize = 36;
  ctx.save();
  ctx.translate(state.player.x, state.player.y);
  ctx.rotate(state.player.angle);
  ctx.drawImage(pImg, -pSize/2, -pSize/2, pSize, pSize);
  ctx.restore();

  // draw sticks (mobile)
  drawStick(sticks.left, true);
  drawStick(sticks.right, false);
}
function drawStick(s, left){
  if (!s.active) return;
  const baseR = s.rBase, knobR = s.rKnob;
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = left? '#26d07c' : '#ff4d4d';
  ctx.beginPath(); ctx.arc(s.cx*DPR, s.cy*DPR, baseR*DPR, 0, Math.PI*2); ctx.fill();
  ctx.globalAlpha = 0.6;
  ctx.beginPath(); ctx.arc(s.x*DPR, s.y*DPR, knobR*DPR, 0, Math.PI*2); ctx.fill();
  ctx.restore();
}

// Keyboard handling
const keys={};
window.addEventListener('keydown',(e)=>{ keys[e.code]=true; });
window.addEventListener('keyup',(e)=>{ keys[e.code]=false; });

let lastTs=0;
function loop(ts){
  if (!state.running) return;
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, (ts - lastTs)/1000);
  lastTs = ts;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

// Buttons
document.getElementById('playBtn').addEventListener('click', ()=>{ if (!state.running){ startGame(); } });
document.getElementById('againBtn').addEventListener('click', ()=>{ startGame(); });

// Start when assets loaded
loadAll(()=>{
  // ready to go
});
