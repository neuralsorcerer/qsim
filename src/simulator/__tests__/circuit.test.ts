/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { describe, it, expect } from "vitest";
import { Circuit } from "../Circuit";
import { Gate } from "../Gate";
import { SparseQuantumState } from "../SparseQuantumState";
import { ComplexNumber } from "../Complex";

/** Dense probability vector for a run of `circuit`. */
const probabilities = (circuit: Circuit): number[] => {
  const state = circuit.run();
  return Array.from({ length: 1 << state.numQubits }, (_, i) => {
    const amp = state.amplitudes.get(i) ?? new ComplexNumber(0, 0);
    return amp.abs() ** 2;
  });
};

const ket = (index: number, width: number) =>
  index.toString(2).padStart(width, "0");

describe("qubit ordering: qubits[0] is the low bit of the gate index", () => {
  // CNOT([c, t]) must flip t when c is set.
  it.each([
    [0, 0],
    [1, 3],
    [2, 2],
    [3, 1],
  ])("CNOT(q0=control, q1=target) maps |%i> to |%i>", (init, want) => {
    const c = new Circuit(2, init);
    c.addGate(Gate.CNOT(), [0, 1]);
    expect(probabilities(c)[want]).toBeCloseTo(1, 12);
  });

  it.each([
    [0, 0],
    [1, 1],
    [2, 3],
    [3, 2],
  ])("CNOT(q1=control, q0=target) maps |%i> to |%i>", (init, want) => {
    const c = new Circuit(2, init);
    c.addGate(Gate.CNOT(), [1, 0]);
    expect(probabilities(c)[want]).toBeCloseTo(1, 12);
  });

  it("Toffoli([c1, c2, t]) flips t only when both controls are set", () => {
    for (let init = 0; init < 8; init++) {
      const bothControls = (init & 1) === 1 && ((init >> 1) & 1) === 1;
      const want = bothControls ? init ^ 0b100 : init;
      const c = new Circuit(3, init);
      c.addGate(Gate.Toffoli(), [0, 1, 2]);
      expect(
        probabilities(c)[want],
        `|${ket(init, 3)}> should map to |${ket(want, 3)}>`
      ).toBeCloseTo(1, 12);
    }
  });

  it.each([
    [0, 0],
    [1, 2],
    [2, 1],
    [3, 3],
  ])("Swap exchanges the two qubits: |%i> to |%i>", (init, want) => {
    const c = new Circuit(2, init);
    c.addGate(Gate.Swap(), [0, 1]);
    expect(probabilities(c)[want]).toBeCloseTo(1, 12);
  });

  it("ControlledPhaseShift phases only the all-ones state", () => {
    const theta = 0.7;
    const phased = new Circuit(2, 3);
    phased.addGate(Gate.ControlledPhaseShift(theta), [0, 1]);
    const amp = phased.run().amplitudes.get(3)!;
    expect(amp.re).toBeCloseTo(Math.cos(theta), 12);
    expect(amp.im).toBeCloseTo(Math.sin(theta), 12);

    const untouched = new Circuit(2, 1);
    untouched.addGate(Gate.ControlledPhaseShift(theta), [0, 1]);
    expect(untouched.run().amplitudes.get(1)!.re).toBeCloseTo(1, 12);
  });
});

describe("well-known circuits", () => {
  it("H then CNOT produces a Bell state", () => {
    const c = new Circuit(2, 0);
    c.addGate(Gate.Hadamard(), [0]);
    c.addGate(Gate.CNOT(), [0, 1]);
    const p = probabilities(c);
    expect(p[0]).toBeCloseTo(0.5, 12);
    expect(p[3]).toBeCloseTo(0.5, 12);
    expect(p[1]).toBeCloseTo(0, 12);
    expect(p[2]).toBeCloseTo(0, 12);
  });

  it("H then two CNOTs produce a 3-qubit GHZ state", () => {
    const c = new Circuit(3, 0);
    c.addGate(Gate.Hadamard(), [0]);
    c.addGate(Gate.CNOT(), [0, 1]);
    c.addGate(Gate.CNOT(), [1, 2]);
    const p = probabilities(c);
    expect(p[0]).toBeCloseTo(0.5, 12);
    expect(p[7]).toBeCloseTo(0.5, 12);
  });

  // One Grover iteration on two qubits is exact: the marked state ends at
  // probability 1, which makes this a sharp check on Oracle and Diffusion.
  it.each([0, 1, 2, 3])(
    "one Grover iteration finds the marked state |%i> with certainty",
    (target) => {
      const c = new Circuit(2, 0);
      c.addGate(Gate.Hadamard(), [0]);
      c.addGate(Gate.Hadamard(), [1]);
      c.addGate(Gate.Oracle(2, target), [0, 1]);
      c.addGate(Gate.Diffusion(2), [0, 1]);
      expect(probabilities(c)[target]).toBeCloseTo(1, 12);
    }
  );

  it("preserves total probability across a mixed circuit", () => {
    const c = new Circuit(4, 0);
    c.addGate(Gate.Hadamard(), [0]);
    c.addGate(Gate.RY(0.3), [1]);
    c.addGate(Gate.RX(1.1), [2]);
    c.addGate(Gate.CNOT(), [0, 3]);
    c.addGate(Gate.Toffoli(), [0, 1, 2]);
    c.addGate(Gate.ControlledPhaseShift(0.4), [1, 3]);
    c.addGate(Gate.Swap(), [2, 3]);
    const total = probabilities(c).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 9);
  });
});

describe("input validation", () => {
  it("rejects a qubit count outside 1..MAX_QUBITS", () => {
    expect(() => new Circuit(0)).toThrow(/between 1 and/);
    expect(() => new Circuit(31)).toThrow(/between 1 and/);
    expect(() => new Circuit(2.5)).toThrow(/between 1 and/);
  });

  it("rejects an initial basis state outside the register", () => {
    expect(() => new Circuit(2, 99)).toThrow(/Initial basis state/);
    expect(() => new Circuit(2, -1)).toThrow(/Initial basis state/);
  });

  it("rejects a gate applied to the wrong number of qubits", () => {
    expect(() => new Circuit(2).addGate(Gate.Hadamard(), [0, 1])).toThrow(
      /expects 1 qubit/
    );
    expect(() => new Circuit(2).addGate(Gate.CNOT(), [0])).toThrow(
      /expects 2 qubit/
    );
  });

  it("rejects repeated targets on a multi-qubit gate", () => {
    expect(() => new Circuit(2).addGate(Gate.CNOT(), [0, 0])).toThrow(
      /distinct/
    );
  });

  it("rejects out-of-range and non-integer qubit indices", () => {
    expect(() => new Circuit(2).addGate(Gate.Hadamard(), [5])).toThrow(
      /out of range/
    );
    expect(() => new Circuit(2).addGate(Gate.Hadamard(), [-1])).toThrow(
      /out of range/
    );
    // A fractional index would be silently truncated by the bit shifts.
    expect(() => new Circuit(3).addGate(Gate.Hadamard(), [1.5])).toThrow(
      /out of range/
    );
  });

  it("names every offending index, not just the largest", () => {
    expect(() => new Circuit(2).addGate(Gate.Toffoli(), [0, -1, 7])).toThrow(
      /-1, 7/
    );
  });

  it("rejects a condition qubit that overlaps the targets", () => {
    expect(() =>
      new Circuit(2).addConditionalGate(Gate.Hadamard(), [0], {
        qubit: 0,
        value: 1,
      })
    ).toThrow(/distinct from target/);
  });

  it("rejects an out-of-range or non-integer condition qubit", () => {
    expect(() =>
      new Circuit(2).addConditionalGate(Gate.Hadamard(), [0], {
        qubit: 9,
        value: 1,
      })
    ).toThrow(/Condition qubit/);
    expect(() =>
      new Circuit(3).addConditionalGate(Gate.Hadamard(), [0], {
        qubit: 1.2,
        value: 1,
      })
    ).toThrow(/Condition qubit/);
  });

  // Circuit validates before applyGate, so exercise the state engine directly.
  it("validates targets inside applyGate as well", () => {
    expect(() =>
      new SparseQuantumState(2).applyGate(Gate.CNOT(), [0])
    ).toThrow(/expects 2 qubit/);
    expect(() =>
      new SparseQuantumState(2).applyGate(Gate.Hadamard(), [5])
    ).toThrow(/out of range/);
    expect(() =>
      new SparseQuantumState(2).applyGate(Gate.CNOT(), [1, 1])
    ).toThrow(/distinct/);
    expect(() =>
      new SparseQuantumState(3).applyGate(Gate.Hadamard(), [0.5])
    ).toThrow(/out of range/);
  });
});
