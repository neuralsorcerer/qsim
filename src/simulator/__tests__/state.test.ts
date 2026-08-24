/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { Circuit } from "../Circuit";
import { Gate } from "../Gate";
import { SparseQuantumState } from "../SparseQuantumState";
import { ComplexNumber } from "../Complex";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("measurement sampling", () => {
  it("splits |+> evenly", () => {
    let zeros = 0;
    const trials = 20000;
    for (let i = 0; i < trials; i++) {
      const c = new Circuit(1, 0);
      c.addGate(Gate.Hadamard(), [0]);
      if (c.run().measure(0) === 0) zeros++;
    }
    expect(zeros / trials).toBeGreaterThan(0.47);
    expect(zeros / trials).toBeLessThan(0.53);
  });

  // Regression: the draw used to be compared against an unnormalized weight,
  // so an unnormalized state was measured with the wrong probabilities.
  it("weighs the draw against the state norm, not a presumed unit norm", () => {
    const trials = 20000;
    let zeros = 0;
    for (let i = 0; i < trials; i++) {
      // 6|0> + 8|1>: unnormalized, with a true P(0) of 36/100.
      const state = new SparseQuantumState(1, 0, false);
      state.amplitudes.set(0, new ComplexNumber(6, 0));
      state.amplitudes.set(1, new ComplexNumber(8, 0));
      if (state.measure(0) === 0) zeros++;
    }
    expect(zeros / trials).toBeGreaterThan(0.33);
    expect(zeros / trials).toBeLessThan(0.39);
  });

  // Regression: rounding could select a branch holding no amplitude, which
  // deleted the whole state and threw from normalize().
  it("never collapses into a branch that holds no amplitude", () => {
    const state = new SparseQuantumState(1, 0);
    state.amplitudes.set(0, new ComplexNumber(1 - 1e-16, 0));
    const { p0 } = state.branchProbabilities(0);
    // Force the draw exactly onto the boundary, which selects outcome 1.
    vi.spyOn(Math, "random").mockReturnValue(p0);

    expect(() => state.measure(0)).not.toThrow();
    expect(state.amplitudes.size).toBeGreaterThan(0);
  });

  it("reports correlated outcomes for a Bell state", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = new Circuit(2, 0);
      c.addGate(Gate.Hadamard(), [0]);
      c.addGate(Gate.CNOT(), [0, 1]);
      const bits = c.run().measureAll();
      seen.add(bits.join(""));
    }
    // Only |00> and |11> are reachable; |01> and |10> must never appear.
    expect([...seen].sort()).toEqual(["00", "11"]);
  });

  it("rejects an out-of-range or non-integer qubit", () => {
    expect(() => new SparseQuantumState(2).measure(5)).toThrow(/out of range/);
    expect(() => new SparseQuantumState(2).measure(0.5)).toThrow(
      /out of range/
    );
  });
});

describe("sparsity", () => {
  // Regression: amplitudes that cancelled to exactly zero were retained, so
  // the map grew monotonically until the state was a dense 2^n vector.
  it("drops amplitudes that cancel to zero", () => {
    const n = 10;
    const c = new Circuit(n, 0);
    for (let i = 0; i < n; i++) c.addGate(Gate.Hadamard(), [i]);
    for (let i = 0; i < n; i++) c.addGate(Gate.Hadamard(), [i]);

    const state = c.run();
    // H^n twice is the identity, so exactly one amplitude survives.
    expect(state.amplitudes.size).toBe(1);
    expect(state.amplitudes.get(0)!.abs()).toBeCloseTo(1, 12);
  });

  it("keeps every genuinely nonzero amplitude", () => {
    const n = 6;
    const c = new Circuit(n, 0);
    for (let i = 0; i < n; i++) c.addGate(Gate.Hadamard(), [i]);
    expect(c.run().amplitudes.size).toBe(1 << n);
  });
});

describe("state primitives", () => {
  it("clone leaves the original untouched", () => {
    const original = new SparseQuantumState(2, 0);
    original.applyGate(Gate.Hadamard(), [0]);

    const copy = original.clone();
    copy.applyGate(Gate.PauliX(), [1]);

    expect([...original.amplitudes.keys()].sort((a, b) => a - b)).toEqual([
      0, 1,
    ]);
    expect([...copy.amplitudes.keys()].sort((a, b) => a - b)).toEqual([2, 3]);
  });

  it("branchProbabilities returns normalized weights", () => {
    const state = new SparseQuantumState(1, 0, false);
    state.amplitudes.set(0, new ComplexNumber(6, 0));
    state.amplitudes.set(1, new ComplexNumber(8, 0));
    const { p0, p1 } = state.branchProbabilities(0);
    expect(p0).toBeCloseTo(0.36, 12);
    expect(p1).toBeCloseTo(0.64, 12);
  });

  it("collapseTo projects and renormalizes", () => {
    const c = new Circuit(2, 0);
    c.addGate(Gate.Hadamard(), [0]);
    c.addGate(Gate.CNOT(), [0, 1]);
    const state = c.run();

    state.collapseTo(0, 1);
    expect(state.amplitudes.size).toBe(1);
    // |11> is the only survivor and carries the full amplitude.
    expect(state.amplitudes.get(3)!.abs()).toBeCloseTo(1, 12);
  });
});
