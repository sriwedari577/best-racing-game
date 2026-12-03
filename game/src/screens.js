// Menu, how-to, pause and results screens. All drawn on the same
// canvas as the race, so a screenshot of any screen is unmistakably a
// screenshot of this game: the track shape on the menu is the real
// circuit, drawn from the same geometry the race drives on.
//
// The how-to screen stays in the game (menu flow, H key) but is never
// the cover: the cover is a race shot. The results screen draws its
// table panel solid and opaque, and the caller draws confetti BEFORE
// the panel, so falling confetti never obscures the standings.

import { VIEW_W, VIEW_H, drawMinimap } from './render.js';
import { formatTime, positionWord } from './race.js';
import { PLAYER_CARS, TRACKS } from './tracks.js';

const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
const BODY = 'Arial, Helvetica, sans-serif';

// Clickable rectangles the menu returns so main.js can hit-test clicks.
// Each entry: {id, x, y, w, h}.
export function menuButtons() {
  const buttons = [];
  PLAYER_CARS.forEach((car, i) => {
    buttons.push({ id: 'car:' + car.id, x: 60 + i * 272, y: 452, w: 252, h: 118 });
  });
  buttons.push({ id: 'track', x: 60, y: 330, w: 792, h: 100 });
  buttons.push({ id: 'howto', x: 880, y: 330, w: 340, h: 100 });
  buttons.push({ id: 'start', x: 330, y: 596, w: 620, h: 74 });
  return buttons;
}

export function drawMenu(ctx, geo, cars, state) {
  ctx.fillStyle = '#0e1a24';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (state.backdrop) {
    ctx.globalAlpha = 0.45;
    ctx.drawImage(state.backdrop, 0, 0, VIEW_W, VIEW_H);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(10, 20, 30, 0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '64px ' + FONT;
  ctx.fillText('CORAL BAY', 60, 108);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('GRAND PRIX', 60, 172);
  ctx.font = 'bold 22px ' + BODY;
  ctx.fillStyle = '#9fe8e8';
  ctx.fillText('3 laps  •  4 cars  •  boost pads  •  drift scoring  •  one hairpin', 60, 208);
  ctx.fillStyle = '#c9d2de';
  ctx.font = '17px ' + BODY;
  ctx.fillText('An original arcade racer — no real cars, no real circuits, just yours to win.', 60, 234);

  // Track choice panel.
  const track = TRACKS[state.trackIndex];
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath(); ctx.roundRect(60, 330, 792, 100, 12); ctx.fill();
  ctx.strokeStyle = state.trackIndex === 0 ? '#ffd94d' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px ' + FONT;
  ctx.fillText('TRACK: ' + track.name, 84, 372);
  ctx.font = '17px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText(track.subtitle + '  —  click or press T to switch circuit', 84, 402);

  // How-to button.
  ctx.fillStyle = '#19dcdc';
  ctx.beginPath(); ctx.roundRect(880, 330, 340, 100, 12); ctx.fill();
  ctx.fillStyle = '#062a2a';
  ctx.font = '26px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('HOW TO PLAY  (H)', 1050, 388);

  // Car cards.
  PLAYER_CARS.forEach((car, i) => {
    const x = 60 + i * 272;
    const selected = state.carIndex === i;
    ctx.fillStyle = selected ? 'rgba(255,217,77,0.22)' : 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.roundRect(x, 452, 252, 118, 12); ctx.fill();
    ctx.strokeStyle = selected ? '#ffd94d' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = selected ? 3 : 1.5; ctx.stroke();
    // Car swatch: a top-down silhouette in the car's colour, with number.
    ctx.save();
    ctx.translate(x + 126, 488);
    ctx.fillStyle = car.color;
    ctx.beginPath(); ctx.ellipse(0, 0, 52, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = car.trim;
    ctx.fillRect(-46, -3, 92, 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px ' + BODY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), 0, 0);
    ctx.fillStyle = '#151515';
    ctx.fillRect(-32, -19, 14, 7); ctx.fillRect(-32, 12, 14, 7);
    ctx.fillRect(18, -19, 14, 7); ctx.fillRect(18, 12, 14, 7);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = '22px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(car.name, x + 126, 528);
    ctx.font = '13px ' + BODY;
    ctx.fillStyle = '#c9d2de';
    ctx.fillText(car.blurb, x + 126, 550);
    ctx.fillText('Press ' + (i + 1) + ' or click', x + 126, 566);
  });

  // Start button.
  ctx.fillStyle = '#e23b3b';
  ctx.beginPath(); ctx.roundRect(330, 596, 620, 74, 12); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '34px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('START RACE  —  ENTER', 640, 646);
  ctx.font = '15px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('Keyboard: arrows / WASD to drive  •  SPACE to drift  •  Mouse: click the menus', 640, 692);

  // Minimap preview, top-right, over the dimmed backdrop.
  drawMinimap(ctx, geo, cars, 980, 30, 250, 180);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

export function drawHowto(ctx) {
  ctx.fillStyle = 'rgba(8, 14, 22, 0.96)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '48px ' + FONT;
  ctx.fillText('HOW TO PLAY', 70, 100);
  ctx.fillStyle = '#ffffff';
  const lines = [
    ['THE RACE', '3 laps around the circuit against VEX, MOSS and ROOK. First across the line wins.'],
    ['THE TRACK', 'Follow the asphalt. Grass and sand slow you down; the red-white kerbs mark the edge.'],
    ['THE TWIST', 'Cyan BOOST PADS fire you forward — hit one just before a corner. Hold SPACE + steer to DRIFT:'],
    ['', 'smoke, sparks and drift points. Release a long drift for a speed burst. Brake EARLY for the hairpin.'],
    ['CONTROLS', '↑ / W accelerate    ↓ / S brake & reverse    ← → / A D steer    SPACE drift'],
    ['', 'ENTER start race    P pause    M mute    R restart    1 / 2 / 3 pick a car    T switch track'],
    ['', 'Mouse: click any menu button. The whole race is keyboard + mouse, nothing else.'],
    ['WINNING', 'Lap counter, position, speed and best lap stay on screen. Finish 1st for the chequered flag.'],
  ];
  let y = 160;
  for (const [head, body] of lines) {
    if (head) {
      ctx.fillStyle = '#19dcdc';
      ctx.font = 'bold 22px ' + BODY;
      ctx.fillText(head, 70, y);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '21px ' + BODY;
    ctx.fillText(body, 220, y);
    y += 46;
  }
  // Finish-line legend: a chequered strip drawn as it appears in-game.
  ctx.fillStyle = '#111111';
  ctx.fillRect(70, 560, 220, 28);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 10; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(70 + c * 22, 560 + r * 14, 22, 14);
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '19px ' + BODY;
  ctx.fillText('The chequered line: cross it after 3 laps to finish. Laps only count once you pass', 310, 572);
  ctx.fillText('all three quarter-way checkpoints — no corner-cutting shortcuts.', 310, 596);
  ctx.fillStyle = '#e23b3b';
  ctx.beginPath(); ctx.roundRect(430, 636, 420, 56, 10); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('BACK  —  H / CLICK', 640, 674);
  ctx.textAlign = 'left';
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '64px ' + FONT;
  ctx.fillText('PAUSED', VIEW_W / 2, 320);
  ctx.font = 'bold 24px ' + BODY;
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('P to resume  •  R to restart the race', VIEW_W / 2, 380);
}

export function drawResults(ctx, standings, race, playerName) {
  ctx.fillStyle = 'rgba(8, 14, 22, 0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const playerRow = standings.find((s) => s.isPlayer);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '58px ' + FONT;
  const headline = playerRow && playerRow.position === 1 ? 'YOU WIN THE GRAND PRIX!' : 'RACE FINISHED — ' + positionWord(playerRow ? playerRow.position : 4);
  ctx.fillText(headline, VIEW_W / 2, 104);
  ctx.font = 'bold 22px ' + BODY;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Chequered flag after ' + race.totalLaps + ' laps  •  ' + race.track.name, VIEW_W / 2, 142);

  // Standings table: solid panel, so the track behind the dim overlay
  // cannot show through the table itself.
  const tx = 290;
  const tw = 700;
  ctx.fillStyle = '#101a26';
  ctx.beginPath(); ctx.roundRect(tx, 178, tw, 260, 12); ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = 'bold 19px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('POS', tx + 24, 212);
  ctx.fillText('DRIVER', tx + 110, 212);
  ctx.fillText('TIME', tx + 340, 212);
  ctx.fillText('BEST LAP', tx + 480, 212);
  ctx.fillText('DRIFT', tx + 620, 212);
  standings.forEach((row, i) => {
    const y = 252 + i * 46;
    if (row.isPlayer) {
      ctx.fillStyle = 'rgba(255,217,77,0.16)';
      ctx.fillRect(tx + 8, y - 26, tw - 16, 40);
    }
    ctx.fillStyle = row.color;
    ctx.beginPath(); ctx.arc(tx + 74, y - 8, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '24px ' + FONT;
    ctx.fillText(positionWord(row.position), tx + 24, y);
    ctx.font = 'bold 22px ' + BODY;
    ctx.fillText(row.name + (row.isPlayer && row.name !== 'YOU' ? '  (YOU)' : ''), tx + 110, y);
    ctx.fillText(row.time !== null && row.time !== undefined ? formatTime(row.time) : '—', tx + 340, y);
    ctx.fillText(formatTime(row.bestLap), tx + 480, y);
    ctx.fillText(String(row.drift), tx + 620, y);
  });
  ctx.textAlign = 'center';
  ctx.font = '19px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('Best lap ' + formatTime(race.bestLap) + '  •  ' + playerName + ' drift score ' + (playerRow ? playerRow.drift : 0), VIEW_W / 2, 478);
  // Buttons.
  ctx.fillStyle = '#e23b3b';
  ctx.beginPath(); ctx.roundRect(300, 516, 300, 64, 10); ctx.fill();
  ctx.fillStyle = '#19dcdc';
  ctx.beginPath(); ctx.roundRect(680, 516, 300, 64, 10); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px ' + FONT;
  ctx.fillText('RACE AGAIN (R)', 450, 558);
  ctx.fillStyle = '#062a2a';
  ctx.fillText('CHANGE CAR (ESC)', 830, 558);
  ctx.font = '16px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('Click a button or press the key shown.', VIEW_W / 2, 624);
}

export function resultsButtons() {
  return [
    { id: 'again', x: 300, y: 516, w: 300, h: 64 },
    { id: 'menu', x: 680, y: 516, w: 300, h: 64 },
  ];
}
