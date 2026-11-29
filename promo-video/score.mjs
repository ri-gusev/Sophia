import { writeFile } from "node:fs/promises";

// Original score. All instruments are synthesized below from oscillators.
const rate = 48_000;
const tau = Math.PI * 2;
const beat = 60 / 104;
const harmony = [
  [38, 53, 57, 60, 64], [34, 53, 57, 60, 62], [41, 53, 57, 60, 67], [36, 52, 55, 62, 64],
  [38, 53, 57, 60, 64], [34, 53, 57, 60, 65], [43, 55, 58, 62, 65], [33, 55, 57, 61, 64],
  [38, 53, 57, 60, 64], [41, 53, 57, 60, 67], [34, 53, 57, 60, 65], [36, 52, 55, 62, 67],
  [38, 53, 57, 60, 64], [34, 53, 57, 60, 62], [43, 55, 58, 62, 65], [33, 55, 57, 61, 64],
  [38, 53, 57, 60, 64], [41, 53, 57, 60, 67], [34, 53, 57, 60, 65], [33, 55, 57, 61, 64],
];
const motif = [69, 72, 76, 74, 72, 69, 67, 69, 65, 69, 72, 74, 76, 74, 72, 69, 69, 72, 77, 73];
const edits = [
  [2.8, .085], [6.5, .047], [10, .115], [13.35, .056], [16.6, .057],
  [21, .108], [24.4, .052], [27.7, .063], [31.25, .055],
  [35, .092], [38.3, .055], [41.1, .048], [43, .083], [47, .10],
];
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
};
const hz = note => 440 * 2 ** ((note - 69) / 12);

export async function writeScore(path, duration) {
  const samples = duration * rate;
  const left = new Float32Array(samples);
  const right = new Float32Array(samples);

  function voice(start, length, amplitude, pan, sample) {
    const offset = Math.round(start * rate);
    const end = Math.min(samples - offset, Math.ceil(length * rate));
    const gains = [Math.cos((pan + 1) * Math.PI / 4), Math.sin((pan + 1) * Math.PI / 4)];
    for (let index = Math.max(0, -offset); index < end; index++) {
      const value = amplitude * sample(index / rate);
      left[offset + index] += value * gains[0];
      right[offset + index] += value * gains[1];
    }
  }

  function key(start, note, strength, pan = 0) {
    const angular = tau * hz(note);
    voice(start, 3.9, strength, pan, t => {
      const phase = angular * t;
      const attack = 1 - Math.exp(-t * 105);
      const fundamental = (Math.sin(phase) + .19 * Math.sin(phase * 1.0019)) * Math.exp(-t * 2.25);
      const hammer = .23 * Math.sin(phase * 2.003) * Math.exp(-t * 4.2)
        + .105 * Math.sin(phase * 3.018) * Math.exp(-t * 8)
        + .055 * Math.sin(phase * 6.06) * Math.exp(-t * 20);
      return attack * (fundamental + hammer);
    });
  }

  function strings(start, note, length, strength, pan, phaseOffset) {
    const angular = tau * hz(note);
    voice(start, length, strength, pan, t => {
      const phase = angular * t + .44 * Math.sin(tau * 4.1 * t + phaseOffset);
      const shape = smooth(t / .75) * smooth((length - t) / 1.45);
      return shape * (.66 * Math.sin(phase) + .22 * Math.sin(phase * 1.003 + phaseOffset)
        + .10 * Math.sin(phase * 2 - .2) + .06 * Math.sin(phase * 3));
    });
  }

  function accent(start, strength) {
    voice(start, 1.7, strength, 0, t => {
      const strike = Math.sin(tau * (44 * t + 1.4 * (1 - Math.exp(-13 * t))));
      return strike * smooth(t / .048) * Math.exp(-t * 4);
    });
    voice(start - .52, 1.4, strength * .19, -.35, t => {
      const shape = smooth(t / .5) * Math.exp(-Math.max(0, t - .5) * 5.2);
      return shape * (Math.sin(tau * 587.33 * t) + .35 * Math.sin(tau * 880.3 * t));
    });
  }

  harmony.forEach((chord, measure) => {
    const t = measure * beat * 4 + .22;
    const lift = measure < 2 ? .74 : measure < 9 ? 1 : measure < 15 ? .86 : .98;
    key(t, chord[0], .154 * lift, -.24);
    if (measure >= 2) key(t + 2 * beat, chord[0] + 12, .061 * lift, .12);
    const pattern = measure < 2 ? [1, 3, 4] : [1, 3, 2, 4, 3];
    pattern.forEach((degree, index) => {
      key(t + [.5, 1.28, 1.78, 2.64, 3.34][index] * beat, chord[degree],
        (.079 - index * .006) * lift, index % 2 ? .34 : -.28);
    });
    if (measure >= 2) {
      chord.slice(1, 4).forEach((note, index) =>
        strings(t - .28, note, 3.9, (.022 - index * .004) * lift, (index - 1) * .75, index * 2.3));
    }
    key(t + 1.39 * beat, motif[measure], .078 * lift, .22);
    if (measure % 2 && measure < 19) key(t + 3.22 * beat, chord[3] + 12, .044 * lift, .34);
  });
  for (const [time, strength] of edits) accent(time, strength);
  for (const [index, note] of [38, 50, 57, 65, 74].entries()) {
    key(47.08 + index * .094, note, .12 - index * .011, (index - 2) * .16);
    if (index > 0) strings(47.02 + index * .06, note, 3.1, .026, (index - 2) * .35, index);
  }

  // Stereo room reflections, followed by a conservative soft peak limiter.
  const delays = [[.084,.19], [.131,.16], [.211,.105], [.34,.077], [.551,.046]];
  for (const [seconds, amount] of delays) {
    const delay = Math.round(rate * seconds);
    for (let i = samples - 1; i >= delay; i--) {
      left[i] += right[i - delay] * amount;
      right[i] += left[i - delay] * amount * .86;
    }
  }
  const wav = Buffer.alloc(44 + samples * 4);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 4, 40);
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    const envelope = smooth(t / .58) * smooth((duration - t) / 1.8);
    wav.writeInt16LE(Math.round(Math.tanh(left[i] * 2.1) * envelope * 32767), 44 + i * 4);
    wav.writeInt16LE(Math.round(Math.tanh(right[i] * 2.1) * envelope * 32767), 46 + i * 4);
  }
  await writeFile(path, wav);
}
