/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { describe, it, expect } from "vitest";
import { Gate } from "../Gate";

/** U†U must be the identity for every gate the simulator offers. */
const assertUnitary = (gate: Gate) => {
  const n = gate.size;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let re = 0;
      let im = 0;
      for (let k = 0; k < n; k++) {
        const a = gate.matrix.get([k, i]); // conjugated
        const b = gate.matrix.get([k, j]);
        re += a.re * b.re + a.im * b.im;
        im += a.re * b.im - a.im * b.re;
      }
      expect(re).toBeCloseTo(i === j ? 1 : 0, 12);
      expect(im).toBeCloseTo(0, 12);
    }
  }
};

describe("gate matrices are unitary", () => {
  const gates: Array<[string, Gate]> = [
    ["Hadamard", Gate.Hadamard()],
    ["PauliX", Gate.PauliX()],
    ["PauliY", Gate.PauliY()],
    ["PauliZ", Gate.PauliZ()],
    ["CNOT", Gate.CNOT()],
    ["Swap", Gate.Swap()],
    ["Toffoli", Gate.Toffoli()],
    ["RX", Gate.RX(0.7)],
    ["RY", Gate.RY(0.7)],
    ["RZ", Gate.RZ(0.7)],
    ["ControlledPhaseShift", Gate.ControlledPhaseShift(0.7)],
    ["Oracle", Gate.Oracle(3, 5)],
    ["Diffusion", Gate.Diffusion(3)],
  ];

  it.each(gates)("%s", (_name, gate) => assertUnitary(gate));
});

describe("rotation gates match their definitions", () => {
  it("RX(theta) = [[cos, -i sin], [-i sin, cos]] at theta/2", () => {
    const t = 0.9;
    const g = Gate.RX(t);
    expect(g.matrix.get([0, 0]).re).toBeCloseTo(Math.cos(t / 2), 12);
    expect(g.matrix.get([0, 1]).im).toBeCloseTo(-Math.sin(t / 2), 12);
    expect(g.matrix.get([1, 0]).im).toBeCloseTo(-Math.sin(t / 2), 12);
  });

  it("RY(theta) is a real rotation by theta/2", () => {
    const t = 0.9;
    const g = Gate.RY(t);
    expect(g.matrix.get([0, 1]).re).toBeCloseTo(-Math.sin(t / 2), 12);
    expect(g.matrix.get([1, 0]).re).toBeCloseTo(Math.sin(t / 2), 12);
  });

  it("RZ(theta) = diag(e^-i theta/2, e^+i theta/2)", () => {
    const t = 0.9;
    const g = Gate.RZ(t);
    expect(g.matrix.get([0, 0]).im).toBeCloseTo(-Math.sin(t / 2), 12);
    expect(g.matrix.get([1, 1]).im).toBeCloseTo(Math.sin(t / 2), 12);
  });
});

describe("Diffusion is the Grover operator 2|s><s| - I", () => {
  it("has 2/N off-diagonal and 2/N - 1 on the diagonal", () => {
    const g = Gate.Diffusion(2);
    expect(g.matrix.get([0, 0]).re).toBeCloseTo(2 / 4 - 1, 12);
    expect(g.matrix.get([0, 1]).re).toBeCloseTo(2 / 4, 12);
  });
});

describe("Oracle marks exactly one basis state", () => {
  it("negates the target and leaves the rest alone", () => {
    const g = Gate.Oracle(2, 3);
    expect(g.matrix.get([3, 3]).re).toBeCloseTo(-1, 12);
    for (const i of [0, 1, 2]) {
      expect(g.matrix.get([i, i]).re).toBeCloseTo(1, 12);
    }
  });
});
