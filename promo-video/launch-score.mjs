import { writeFile } from "node:fs/promises";

// Original arrangement for the 60-second Sophia launch trailer, at 120 BPM.
const RATE = 48_000;
const LENGTH = 60;
const TAU = 2 * Math.PI;
const BEAT = .5;
const CHORD = {
  dm: [38, 53, 57, 60, 64],
  bb: [34, 53, 57, 60, 62],
  f: [41, 53, 55, 57, 60],
  c: [36, 52, 55, 57, 62],
  gm: [43, 53, 58, 62, 69],
  a: [33, 52, 55, 61, 64],
};
const SECTIONS = [
  { start: 0, chords: ["dm", "bb"], melody: [69, 76], bass: .30, drums: 0, air: .65 },
  { start: 4, chords: ["f", "c", "dm"], melody: [72, 74, 69], bass: .74, drums: .56, air: .63 },
  { start: 10, chords: ["dm", "bb", "f", "c", "gm", "a"], melody: [69, 72, 77, 76, 74, 73], bass: 1, drums: .92, air: .69 },
  { start: 22, chords: ["dm", "bb", "dm", "c", "gm", "a"], melody: [69, 74, 76, 74, 77, 76], bass: .92, drums: 1, air: .53 },
  { start: 34, chords: ["bb", "f", "dm", "bb", "a"], melody: [72, 69, 76, 74, 73], bass: .47, drums: .30, air: .88 },
  { start: 44, chords: ["dm", "c", "bb", "gm", "a"], melody: [69, 76, 77, 74, 73], bass: .81, drums: .72, air: .73 },
  { start: 53, chords: ["bb", "a"], melody: [77, 76], bass: 1, drums: .96, air: 1 },
];
const CUES = [
  [1.75, .18], [4, .86], [6.5, .22], [8.4, .34],
  [10, .97], [12.4, .25], [14.5, .41], [17, .22], [19.25, .33], [21, .24],
  [22, 1], [24.35, .42], [26.75, .24], [28.5, .36], [30.75, .28], [32.8, .34],
  [34, .61], [36.4, .24], [39, .23], [41.25, .34], [43.1, .23],
  [44, .81], [46.15, .34], [48.05, .24], [50.2, .38], [52.1, .22],
  [53, .99], [55.4, .37], [57, .82],
];

function smooth(value) {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

const hz = note => 440 * 2 ** ((note - 69) / 12);

export async function writeLaunchScore(path, duration = LENGTH) {
  if (duration !== LENGTH) throw new RangeError("The Sophia launch score is arranged for exactly 60 seconds.");
  const count = LENGTH * RATE;
  const left = new Float32Array(count);
  const right = new Float32Array(count);

  function voice(start, length, level, pan, synth) {
    const first = Math.round(start * RATE);
    const samples = Math.min(count - first, Math.ceil(length * RATE));
    const angle = (pan + 1) * Math.PI / 4;
    const l = level * Math.cos(angle);
    const r = level * Math.sin(angle);
    for (let i = Math.max(0, -first); i < samples; i++) {
      const value = synth(i / RATE);
      left[first + i] += value * l;
      right[first + i] += value * r;
    }
  }

  function pluck(at, note, level, pan, bright = 1) {
    const frequency = TAU * hz(note);
    voice(at, 2.65, level, pan, t => {
      const p = frequency * t;
      const attack = 1 - Math.exp(-125 * t);
      const body = (.90 * Math.sin(p) + .18 * Math.sin(p * 1.002 + .2)) * Math.exp(-2.35 * t);
      const wire = (.27 * Math.sin(2.004 * p) * Math.exp(-4 * t)
        + .13 * Math.sin(3.009 * p) * Math.exp(-8.4 * t)
        + .04 * Math.sin(5.02 * p) * Math.exp(-17 * t)) * bright;
      return attack * (body + wire);
    });
  }

  function bass(at, note, level, length) {
    const frequency = TAU * hz(note);
    voice(at, length, level, 0, t => {
      const p = t * frequency;
      const envelope = smooth(t / .042) * Math.exp(-2.2 * t) * smooth((length - t) / .19);
      return envelope * (Math.sin(p) + .24 * Math.sin(2 * p) + .09 * Math.sin(3 * p) * Math.exp(-3.6 * t));
    });
  }

  function pad(at, note, level, pan, length, phase) {
    const frequency = TAU * hz(note);
    voice(at, length, level, pan, t => {
      const vibrato = .29 * Math.sin(TAU * 3.8 * t + phase);
      const p = frequency * t + vibrato;
      const envelope = smooth(t / .48) * smooth((length - t) / .86);
      return envelope * (.74 * Math.sin(p) + .24 * Math.sin(p * 1.004 + phase) + .119 * Math.sin(p * 2));
    });
  }

  function kick(at, level) {
    voice(at, .56, level, 0, t => {
      const p = TAU * (47 * t + 1.19 * (1 - Math.exp(-29 * t)));
      return (Math.sin(p) + .10 * Math.sin(2 * p)) * smooth(t / .012) * Math.exp(-7.6 * t);
    });
  }

  function percussion(at, level, kind, pan) {
    const hat = kind === "hat";
    const length = hat ? .13 : .30;
    let state = (Math.round(at * RATE) * 16807 + 97) | 0;
    let low = 0;
    voice(at, length, level, pan, t => {
      state = (Math.imul(state, 1664525) + 1013904223) | 0;
      const white = state / 2147483648;
      low += (white - low) * (hat ? .48 : .13);
      const contour = smooth(t / .007) * Math.exp(-t * (hat ? 37 : 17));
      const skin = hat ? 0 : .24 * Math.sin(TAU * (156 * t + .12 * Math.exp(-22 * t)));
      return (white - low + skin) * contour;
    });
  }

  function sweep(at, importance) {
    if (importance > .5) kick(at, .13 * importance);
    voice(at - .26, .88, .082 * importance, .14, t => {
      const click = Math.sin(TAU * (570 * t + 19 * t * t)) + .23 * Math.sin(TAU * 880 * t);
      const shape = smooth(t / .22) * Math.exp(-Math.max(0, t - .24) * 12);
      return click * shape;
    });
  }

  for (const [sectionIndex, section] of SECTIONS.entries()) {
    const nextStart = SECTIONS[sectionIndex + 1]?.start ?? 57;
    section.chords.forEach((name, index) => {
      const start = section.start + index * 4 * BEAT;
      const remaining = nextStart - start;
      const chord = CHORD[name];
      const firstOfBreak = section.start === 34 && index === 0;
      const bassLevel = firstOfBreak ? .025 : section.bass;
      const drumLevel = firstOfBreak ? 0 : section.drums;
      bass(start + .025, chord[0], .147 * bassLevel, Math.min(1.04, remaining));
      if (remaining > 1.30 && section.start > 0) bass(start + 1.265, chord[0], .089 * bassLevel, .56);
      const notes = remaining < 1.5 ? [2, 4] : [1, 3, 2, 4, 3];
      for (const [step, degree] of notes.entries()) {
        const offset = [.125, .51, .76, 1.255, 1.76][step];
        const lift = index % 2 ? .9 : 1;
        pluck(start + offset, chord[degree], (.075 - step * .006) * lift, step % 2 ? .31 : -.23,
          section.start === 34 ? .73 : 1);
      }
      const melody = section.melody[index];
      pluck(start + .38, melody, .088, .22);
      if (remaining > 1.42 && !firstOfBreak) pluck(start + 1.43, index % 2 ? chord[3] + 12 : melody, .047, -.31, .78);
      for (const [i, tone] of chord.slice(1, 4).entries()) {
        pad(start - .08, tone, (.027 - .004 * i) * section.air, (i - 1) * .65,
          Math.min(2.82, remaining + .69), i * 1.7);
      }
      if (drumLevel > 0) {
        kick(start, .149 * drumLevel);
        if (remaining > 1.55) {
          kick(start + (index % 2 ? 1.25 : 1), .105 * drumLevel);
          percussion(start + .501, .035 * drumLevel, "clap", .03);
          percussion(start + 1.501, .047 * drumLevel, "clap", .12);
        }
        for (let step = 0; step < 4; step++) {
          const time = step * BEAT + .26;
          if (time < remaining) percussion(start + time, (.021 + (step % 2) * .009) * drumLevel,
            "hat", step % 2 ? -.39 : .30);
        }
      }
    });
  }
  for (const [at, importance] of CUES) sweep(at, importance);

  // A-dominant to D minor. Leave the final three seconds to decay naturally.
  const ending = [38, 50, 57, 65, 69, 74];
  bass(57.04, ending[0], .13, 1.91);
  ending.forEach((note, index) => {
    pluck(57.03 + index * .088, note, .118 - index * .007, (index - 2.5) * .17, .75);
    if (index > 1) pad(57 + index * .047, note, .022, (index - 3.5) * .39, 3.06, index);
  });

  // Cross-channel room reflections. Reverse iteration keeps each tap feed-forward.
  for (const [seconds, amount] of [[.072, .12], [.139, .10], [.243, .073], [.391, .047]]) {
    const lag = Math.round(seconds * RATE);
    for (let i = count - 1; i >= lag; i--) {
      left[i] += right[i - lag] * amount;
      right[i] += left[i - lag] * amount * .83;
    }
  }

  const wav = Buffer.alloc(44 + count * 4);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(count * 4, 40);
  for (let i = 0; i < count; i++) {
    const t = i / RATE;
    const envelope = smooth(t / .35) * smooth((LENGTH - t) / 1.38);
    wav.writeInt16LE(Math.round(Math.tanh(left[i] * 1.85) * envelope * 32767), 44 + i * 4);
    wav.writeInt16LE(Math.round(Math.tanh(right[i] * 1.85) * envelope * 32767), 46 + i * 4);
  }
  await writeFile(path, wav);
}
