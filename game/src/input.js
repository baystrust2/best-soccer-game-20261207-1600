// Keyboard and mouse state, kept as one small object the game loop reads.
// Movement keys are WASD or arrows; Space shoots (hold to charge), X passes,
// Q/Tab switches the controlled player, P pauses, M mutes, R restarts, Enter
// confirms. A mouse click on the pitch passes toward that spot; clicks on
// menus are hit-tested by the renderer through `consumeClick`.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered: cleared each frame by the loop
    this.mouse = { x: 0, y: 0, worldX: 0, worldY: 0, clicked: false, down: false };
    this.canvas = canvas;
    this.onFirstGesture = null;
    this._gestured = false;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.gesture();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.mouse.down = true;
      this.mouse.clicked = true;
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
      this.gesture();
      e.preventDefault();
    });
    window.addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
  }

  gesture() {
    if (this._gestured) return;
    this._gestured = true;
    if (this.onFirstGesture) this.onFirstGesture();
  }

  down(code) {
    return this.keys.has(code);
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }

  // Combined movement vector from WASD or arrows, normalised.
  moveVector() {
    let x = 0;
    let y = 0;
    if (this.down('KeyA') || this.down('ArrowLeft')) x -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) x += 1;
    if (this.down('KeyW') || this.down('ArrowUp')) y -= 1;
    if (this.down('KeyS') || this.down('ArrowDown')) y += 1;
    const len = Math.hypot(x, y);
    if (len > 0) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  get sprinting() {
    return this.down('ShiftLeft') || this.down('ShiftRight');
  }

  get shootHeld() {
    return this.down('Space');
  }
}
