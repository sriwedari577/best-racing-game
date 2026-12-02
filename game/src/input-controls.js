// Input: keyboard driving plus mouse clicks on the canvas menus.
// The game never needs the mouse on the road — steering, throttle, brake
// and drift are all keys — but every menu choice is also clickable, and
// clicking is how the title screen starts a race.

export function makeInput() {
  return {
    keys: new Set(),
    steer: 0,       // -1 left .. 1 right, smoothed in the reader
    throttle: 0,
    brake: 0,
    drift: false,
    clicks: [],     // queued {x, y} in canvas coordinates
    justPressed: new Set(),
    startedAudio: false,
  };
}

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'drift',
  Enter: 'confirm',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  KeyH: 'howto',
  Digit1: 'car1',
  Digit2: 'car2',
  Digit3: 'car3',
  KeyT: 'track',
  Escape: 'back',
};

export function attachInput(input, canvas, onFirstGesture) {
  const down = (e) => {
    const name = KEYMAP[e.code];
    if (name) {
      if (!input.keys.has(name)) input.justPressed.add(name);
      input.keys.add(name);
      if (['up', 'down', 'left', 'right', 'drift'].includes(name)) e.preventDefault();
    }
    if (onFirstGesture) onFirstGesture();
  };
  const up = (e) => {
    const name = KEYMAP[e.code];
    if (name) input.keys.delete(name);
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('mousedown', (e) => {
    const r = canvas.getBoundingClientRect();
    input.clicks.push({
      x: (e.clientX - r.left) * (canvas.width / r.width),
      y: (e.clientY - r.top) * (canvas.height / r.height),
    });
    if (onFirstGesture) onFirstGesture();
  });
  // Touch: a tap counts as a click; holding the left/right halves of the
  // screen steers, the middle third is throttle.
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    for (const t of e.changedTouches) {
      input.clicks.push({
        x: (t.clientX - r.left) * (canvas.width / r.width),
        y: (t.clientY - r.top) * (canvas.height / r.height),
      });
    }
    if (onFirstGesture) onFirstGesture();
  }, { passive: false });
}

// Read the current drive intent from held keys. Steering eases toward the
// held direction so the car does not snap sideways.
export function readDrive(input, dt) {
  const left = input.keys.has('left');
  const right = input.keys.has('right');
  const want = (right ? 1 : 0) - (left ? 1 : 0);
  const rate = want === 0 ? 6 : 4.5;
  input.steer += (want - input.steer) * Math.min(1, rate * dt);
  if (Math.abs(input.steer) < 0.02) input.steer = 0;
  input.throttle = input.keys.has('up') ? 1 : 0;
  input.brake = input.keys.has('down') ? 1 : 0;
  input.drift = input.keys.has('drift');
  return {
    throttle: input.throttle,
    brake: input.brake,
    steer: input.steer,
    drift: input.drift,
  };
}

// Consume one queued click inside a rectangle, in canvas coordinates.
export function clickedIn(input, x, y, w, h) {
  for (let i = 0; i < input.clicks.length; i++) {
    const c = input.clicks[i];
    if (c.x >= x && c.x <= x + w && c.y >= y && c.y <= y + h) {
      input.clicks.splice(i, 1);
      return true;
    }
  }
  return false;
}

export function consumeClicks(input) {
  input.clicks.length = 0;
}

export function consumeJustPressed(input) {
  const out = new Set(input.justPressed);
  input.justPressed.clear();
  return out;
}

// A click anywhere (used on the countdown/results screens).
export function anyClick(input) {
  if (input.clicks.length > 0) {
    input.clicks.length = 0;
    return true;
  }
  return false;
}
