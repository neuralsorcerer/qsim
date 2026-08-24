/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { describe, it, expect } from "vitest";
import { Circuit } from "../Circuit";
import { Gate } from "../Gate";
import { ComplexNumber } from "../Complex";

/*
 * A second, deliberately independent simulator: dense arrays, no mathjs, no
 * sparse map, and matrices written straight from the textbook definitions
 * rather than reused from Gate. Randomized circuits are run through both
 * engines and the amplitudes compared, so a mistake in the sparse engine's
 * indexing or in a gate matrix has to be reproduced here to go unnoticed.
 */

type C = { re: number; im: number };
const mul = (a: C, b: C): C => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
const add = (a: C, b: C): C => ({ re: a.re + b.re, im: a.im + b.im });
const zero = (): C => ({ re: 0, im: 0 });

const single = {
  H: (): C[][] => [
    [{ re: Math.SQRT1_2, im: 0 }, { re: Math.SQRT1_2, im: 0 }],
    [{ re: Math.SQRT1_2, im: 0 }, { re: -Math.SQRT1_2, im: 0 }],
  ],
  X: (): C[][] => [
    [zero(), { re: 1, im: 0 }],
    [{ re: 1, im: 0 }, zero()],
  ],
  Y: (): C[][] => [
    [zero(), { re: 0, im: -1 }],
    [{ re: 0, im: 1 }, zero()],
  ],
  Z: (): C[][] => [
    [{ re: 1, im: 0 }, zero()],
    [zero(), { re: -1, im: 0 }],
  ],
  RX: (t: number): C[][] => [
    [{ re: Math.cos(t / 2), im: 0 }, { re: 0, im: -Math.sin(t / 2) }],
    [{ re: 0, im: -Math.sin(t / 2) }, { re: Math.cos(t / 2), im: 0 }],
  ],
  RY: (t: number): C[][] => [
    [{ re: Math.cos(t / 2), im: 0 }, { re: -Math.sin(t / 2), im: 0 }],
    [{ re: Math.sin(t / 2), im: 0 }, { re: Math.cos(t / 2), im: 0 }],
  ],
  RZ: (t: number): C[][] => [
    [{ re: Math.cos(-t / 2), im: Math.sin(-t / 2) }, zero()],
    [zero(), { re: Math.cos(t / 2), im: Math.sin(t / 2) }],
  ],
};

const apply1 = (state: C[], qubit: number, m: C[][]): C[] => {
  const out = state.map(zero);
  for (let index = 0; index < state.length; index++) {
    const bit = (index >> qubit) & 1;
    for (let next = 0; next < 2; next++) {
      const element = m[next][bit];
      if (element.re === 0 && element.im === 0) continue;
      const target = next ? index | (1 << qubit) : index & ~(1 << qubit);
      out[target] = add(out[target], mul(state[index], element));
    }
  }
  return out;
};

const permute = (state: C[], move: (index: number) => number): C[] => {
  const out = state.map(zero);
  for (let index = 0; index < state.length; index++) out[move(index)] = state[index];
  return out;
};

const applyCNOT = (state: C[], control: number, target: number) =>
  permute(state, (i) => (((i >> control) & 1) === 1 ? i ^ (1 << target) : i));

const applyToffoli = (state: C[], c1: number, c2: number, target: number) =>
  permute(state, (i) =>
    ((i >> c1) & 1) === 1 && ((i >> c2) & 1) === 1 ? i ^ (1 << target) : i
  );

const applySwap = (state: C[], a: number, b: number) =>
  permute(state, (i) =>
    ((i >> a) & 1) !== ((i >> b) & 1) ? i ^ (1 << a) ^ (1 << b) : i
  );

const applyCPhase = (state: C[], a: number, b: number, theta: number) =>
  state.map((v, i) =>
    ((i >> a) & 1) === 1 && ((i >> b) & 1) === 1
      ? mul(v, { re: Math.cos(theta), im: Math.sin(theta) })
      : { ...v }
  );

/** Index of `full` restricted to `qubits`, with qubits[0] as the low bit. */
const subIndex = (full: number, qubits: number[]) => {
  let sub = 0;
  for (let k = 0; k < qubits.length; k++) sub |= ((full >> qubits[k]) & 1) << k;
  return sub;
};

const applyOracle = (state: C[], qubits: number[], target: number) =>
  state.map((v, i) =>
    subIndex(i, qubits) === target ? { re: -v.re, im: -v.im } : { ...v }
  );

const applyDiffusion = (state: C[], qubits: number[]): C[] => {
  const width = 1 << qubits.length;
  const out = state.map(zero);
  const cosets = new Map<number, number[]>();
  for (let index = 0; index < state.length; index++) {
    let rest = index;
    for (const q of qubits) rest &= ~(1 << q);
    const bucket = cosets.get(rest);
    if (bucket) bucket.push(index);
    else cosets.set(rest, [index]);
  }
  for (const indices of cosets.values()) {
    let sumRe = 0;
    let sumIm = 0;
    for (const i of indices) {
      sumRe += state[i].re;
      sumIm += state[i].im;
    }
    for (const i of indices) {
      out[i] = {
        re: (2 / width) * sumRe - state[i].re,
        im: (2 / width) * sumIm - state[i].im,
      };
    }
  }
  return out;
};

/** xorshift32, so the generated circuits are identical on every run. */
const makeRandom = (seed: number) => {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return (x % 100000) / 100000;
  };
};

describe("sparse engine matches an independent dense reference", () => {
  it("agrees on 300 randomized circuits", () => {
    const random = makeRandom(0x9e3779b9);
    let worst = 0;

    for (let trial = 0; trial < 300; trial++) {
      const n = 2 + Math.floor(random() * 4); // 2..5 qubits
      const size = 1 << n;
      const initial = Math.floor(random() * size);

      const circuit = new Circuit(n, initial);
      let reference: C[] = Array.from({ length: size }, (_, i) =>
        i === initial ? { re: 1, im: 0 } : zero()
      );

      const depth = 1 + Math.floor(random() * 12);
      for (let d = 0; d < depth; d++) {
        const order = Array.from({ length: n }, (_, i) => i)
          .map((v) => ({ v, k: random() }))
          .sort((a, b) => a.k - b.k)
          .map((o) => o.v);
        const [q0, q1, q2] = order;
        const theta = (random() * 4 - 2) * Math.PI;

        switch (Math.floor(random() * 11)) {
          case 0:
            circuit.addGate(Gate.Hadamard(), [q0]);
            reference = apply1(reference, q0, single.H());
            break;
          case 1:
            circuit.addGate(Gate.PauliX(), [q0]);
            reference = apply1(reference, q0, single.X());
            break;
          case 2:
            circuit.addGate(Gate.PauliY(), [q0]);
            reference = apply1(reference, q0, single.Y());
            break;
          case 3:
            circuit.addGate(Gate.PauliZ(), [q0]);
            reference = apply1(reference, q0, single.Z());
            break;
          case 4:
            circuit.addGate(Gate.RX(theta), [q0]);
            reference = apply1(reference, q0, single.RX(theta));
            break;
          case 5:
            circuit.addGate(Gate.RY(theta), [q0]);
            reference = apply1(reference, q0, single.RY(theta));
            break;
          case 6:
            circuit.addGate(Gate.RZ(theta), [q0]);
            reference = apply1(reference, q0, single.RZ(theta));
            break;
          case 7:
            circuit.addGate(Gate.CNOT(), [q0, q1]);
            reference = applyCNOT(reference, q0, q1);
            break;
          case 8:
            circuit.addGate(Gate.Swap(), [q0, q1]);
            reference = applySwap(reference, q0, q1);
            break;
          case 9:
            circuit.addGate(Gate.ControlledPhaseShift(theta), [q0, q1]);
            reference = applyCPhase(reference, q0, q1, theta);
            break;
          default:
            if (n >= 3) {
              circuit.addGate(Gate.Toffoli(), [q0, q1, q2]);
              reference = applyToffoli(reference, q0, q1, q2);
            } else {
              circuit.addGate(Gate.Hadamard(), [q0]);
              reference = apply1(reference, q0, single.H());
            }
        }
      }

      // Always finish with a wide operator over a random subset of qubits.
      const width = 1 + Math.floor(random() * n);
      const subset = Array.from({ length: n }, (_, i) => i)
        .map((v) => ({ v, k: random() }))
        .sort((a, b) => a.k - b.k)
        .map((o) => o.v)
        .slice(0, width);
      const marked = Math.floor(random() * (1 << width));

      circuit.addGate(Gate.Oracle(width, marked), subset);
      reference = applyOracle(reference, subset, marked);
      circuit.addGate(Gate.Diffusion(width), subset);
      reference = applyDiffusion(reference, subset);

      const state = circuit.run();
      let norm = 0;
      for (const v of reference) norm += v.re * v.re + v.im * v.im;
      norm = Math.sqrt(norm);

      for (let i = 0; i < size; i++) {
        const actual = state.amplitudes.get(i) ?? new ComplexNumber(0, 0);
        worst = Math.max(
          worst,
          Math.abs(actual.re - reference[i].re / norm),
          Math.abs(actual.im - reference[i].im / norm)
        );
      }
    }

    expect(worst).toBeLessThan(1e-9);
  });
});
