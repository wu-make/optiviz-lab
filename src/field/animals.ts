import { line, oval, shape, tone, type Ctx } from './illustration';
import { traits } from './evolution';

export function ant(c: Ctx, step: number, load: boolean) {
  c.lineCap = 'round';
  oval(c, -1, 2, 12, 4.7, '#3918114d');
  for (const side of [-1, 1]) {
    for (let j = -1; j <= 1; j++) {
      const walk = side * (j ? 1 : -1) * Math.sin(step);
      const knee = 4.6 * j + walk * 1.6;
      const tip = 8.8 * j + 2.5 * walk;
      c.beginPath(); c.moveTo(j * 2, 0); c.lineTo(knee, 5.5 * side);
      c.lineTo(tip, (8.3 + 0.7 * walk) * side); c.lineTo(tip - 1.2, 9.2 * side);
      c.strokeStyle = '#2b170f'; c.lineWidth = 1.27; c.stroke();
    }
    const tip = side * (5.4 + 1.25 * Math.cos(step * 0.4));
    line(c, 8, 2 * side, 12, tip, '#27170e', 1.1);
    line(c, 12, tip, 15, tip - side * 1.6, '#27170e', 1);
  }
  oval(c, -7.7, 0, 5.9, 4.1, '#201815');
  oval(c, -8.1, -1.85, 3.5, 1.07, '#725041');
  oval(c, -0.4, 0, 4.1, 2.85, '#532315');
  oval(c, 0.35, -1, 2.6, 1.1, '#ac522a');
  oval(c, 6.3, 0, 4.1, 3.75, '#331b13');
  oval(c, 6.4, -1.4, 2.6, 1.55, '#824224');
  for (const side of [-1, 1]) oval(c, 7.3, side * 2.8, 1.1, 0.85, '#0d0907');
  if (load) {
    shape(c, 'M9,-2 L14,-5 L18,-2 L17,3 L11,4 Z', '#ffe8a6', '#934312', 0.85);
    shape(c, 'M9,-2 L14,-5 L18,-2 L13,0 Z', '#fffef1');
    shape(c, 'M13,0 L18,-2 L17,3 L13,4 Z', '#ef9d29');
  }
}

export function moth(c: Ctx, genes: string, wing = 1) {
  const { shade, spots, band } = traits(genes);
  const dark = tone(shade, -18), light = tone(shade, 13);
  for (const side of [-1, 1]) {
    c.save(); c.scale(side * wing, 1);
    shape(c, 'M1,1 Q18,-8 28,8 Q26,25 12,24 Q6,23 2,15Z', tone(shade, -4), dark, 1.1);
    shape(c, 'M3,-8 C10,-15 29,-25 39,-21 C43,-17 37,-5 36,1 Q32,8 23,9 L4,6Z', tone(shade), dark, 1.1);
    shape(c, 'M4,-7 Q27,-24 39,-21 L35,-17 Q24,-18 4,-4Z', light);
    for (let i = 0; i < 6; i++) line(c, 3, -3, 36 - i * i * 0.48, -17 + i * 5, '#36211642', 0.65);
    for (let j = 0; j < band; j++) {
      c.save(); c.translate(j * 6, -j * 1.8);
      shape(c, 'M13,-13 Q18,-9 15,-5 L20,-3 L15,6 L19,8 L23,-2 L18,-6 L19,-16Z', dark);
      c.restore();
    }
    for (let j = 0; j < spots; j++) {
      const x = [30, 14, 24, 10][j], y = [-10, 14, 2, -5][j];
      oval(c, x, y, 3.5, 3, '#24170ead');
      oval(c, x, y, 2.3, 1.9, '#fff3d6d6');
      oval(c, x, y, 1.2, 1.3, '#37281a');
    }
    for (let i = 0; i < 11; i++) {
      oval(c, 10 + i * 1.55, 21 - i * i * 0.1, 0.95, 1.35, dark);
      oval(c, 31 + Math.sin(i / 4) * 4, -18 + i * 2, 0.85, 0.9, dark);
    }
    c.restore();
    line(c, 1, -9, 8 * side, -22, '#291b11', 1.3);
    line(c, 8 * side, -22, 12 * side, -24, '#261e19', 1.5);
  }
  oval(c, 0, 4, 3.7, 14, dark);
  oval(c, 0, -5, 4.6, 7.5, tone(shade, -6));
  oval(c, -0.6, -6, 1.7, 5.2, light);
  for (let j = 0; j < 4; j++) line(c, -2, 3 + j * 3, 2, 3 + j * 3, light, 0.66);
}

export function bird(c: Ctx, t: number) {
  shape(c, 'M-15,-7 L-54,-11 L-48,0 L-54,11 L-15,7 Z', '#122534', '#061524');
  line(c, -21, -4, -49, -7, '#bcd6ce', 2);
  line(c, -21, 4, -49, 7, '#bcd6ce', 2);
  for (const side of [-1, 1]) {
    c.save(); c.scale(1, side * (0.71 + 0.29 * Math.cos(t * 16)));
    shape(c, 'M14,0 Q12,35 -28,78 Q-32,57 -24,44 Q-34,43 -31,37 L-22,6 Z', '#153547', '#102530', 1.3);
    for (let i = 0; i < 8; i++) {
      c.save(); c.translate(-16 + 3 * i, 33 + 2.7 * i); c.rotate(0.38 + i * 0.05);
      oval(c, -2, 9, 3.75, 16, i < 4 ? '#305970' : '#19394e'); c.restore();
    }
    shape(c, 'M9,10 Q6,25 -14,46 L-25,41 Q-17,21 -19,11Z', '#557e89');
    shape(c, 'M-18,24 L-6,37 L-10,43 L-22,30Z', '#fff1d4');
    c.restore();
  }
  oval(c, -5, 0, 26, 13, '#657e49');
  oval(c, 3, 0, 18, 10, '#89a066');
  oval(c, 17, 0, 13, 12, '#142632');
  for (const side of [-1, 1]) {
    oval(c, 17, side * 7.5, 8, 3.2, '#fff8d5');
    oval(c, 22, side * 5.5, 2.5, 2.3, '#0b0d0c');
    oval(c, 23, side * 5.5, 0.9, 0.8, '#fff');
  }
  shape(c, 'M27,-4 L38,0 L27,4Z', '#efb247', '#633b16');
}

export function koi(c: Ctx, phase: number, index: number) {
  const orange = ['#f18736', '#e5542a', '#ffbb39', '#df5025'][index % 4];
  const white = index % 5 === 0 ? '#243339' : '#fff3d9';
  const tail = Math.sin(phase) * 0.48;
  c.save(); c.translate(-14, 0); c.rotate(tail);
  shape(c, 'M4,-6 Q-10,-1 -26,-10 L-20,0 L-26,10 Q-10,1 4,6Z', '#ffdfabb2', '#ffdab5a3');
  oval(c, -4, 0, 9, 3, orange);
  c.restore();
  for (const side of [-1, 1]) {
    oval(c, 3, 8 * side, 9, 4, '#ffdda6bc', side * (-0.75 + tail));
    oval(c, -9, 6 * side, 6, 2.4, '#fcb765aa', side * -0.55);
  }
  shape(c, 'M-18,0 C-6,-12 21,-11 22,0 C21,11 -6,12 -18,0Z', white);
  oval(c, 13, -0.7, 5, 5.7, orange);
  oval(c, 0, 2.2, 7.5, 5.4, orange, 0.2);
  oval(c, -8, -2, 5, 3.3, index % 3 === 0 ? '#20262e' : orange);
  line(c, -12, 0, 9, 0, '#ffedd68c', 1.7);
  for (const s of [-1, 1]) oval(c, 16, s * 5.3, 1.7, 1.35, '#192431');
}
