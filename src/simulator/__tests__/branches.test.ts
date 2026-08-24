/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { describe, it, expect } from "vitest";
import { Circuit } from "../Circuit";
import { Gate } from "../Gate";
import { SparseQuantumState } from "../SparseQuantumState";

type Accumulated = {
  probs: number[];
  bloch: number[][];
  weight: number;
  branches: number;
};

/**
 * Mirrors what the circuit builder does with the branches it is handed:
 * probabilities and Bloch vectors accumulated over the mixture.
 */
const accumulate = (
  visitAll: (visit: (s: SparseQuantumState, w: number) => void) => void,
  numQubits: number
): Omit<Accumulated, "branches"> => {
  const size = 1 << numQubits;
  const probs = new Array<number>(size).fill(0);
  const ex = new Array<number>(numQubits).fill(0);
  const ey = new Array<number>(numQubits).fill(0);
  const ez = new Array<number>(numQubits).fill(0);

  visitAll((state, weight) => {
    for (const [index, amp] of state.amplitudes) {
      const prob = amp.abs() ** 2;
      probs[index] += weight * prob;
      for (let q = 0; q < numQubits; q++) {
        const bit = (index >> q) & 1;
        ez[q] += weight * (bit === 0 ? prob : -prob);
        if (bit === 0) {
          const partner = state.amplitudes.get(index ^ (1 << q));
          if (partner) {
            const coeff = amp.conjugate().mul(partner);
            ex[q] += weight * 2 * coeff.re;
            ey[q] += weight * 2 * coeff.im;
          }
        }
      }
    }
  });

  const weight = probs.reduce((a, b) => a + b, 0);
  const norm = weight > 0 ? weight : 1;
  return {
    probs: probs.map((p) => p / norm),
    bloch: Array.from({ length: numQubits }, (_, q) => [
      ex[q] / norm,
      ey[q] / norm,
      ez[q] / norm,
    ]),
    weight,
  };
};

const exact = (build: () => Circuit, n: number): Accumulated => {
  let branches = 0;
  const result = accumulate((visit) => {
    branches = build().forEachBranch((state, weight) => visit(state, weight))
      .branches;
  }, n);
  return { ...result, branches };
};

/** Ground truth: run the whole circuit once per shot and average. */
const monteCarlo = (build: () => Circuit, n: number, shots: number) =>
  accumulate((visit) => {
    for (let i = 0; i < shots; i++) visit(build().run(), 1 / shots);
  }, n);

describe("circuits without conditional gates", () => {
  it("have exactly one branch of weight 1", () => {
    const c = new Circuit(2, 0);
    c.addGate(Gate.Hadamard(), [0]);
    c.addGate(Gate.CNOT(), [0, 1]);

    let branches = 0;
    let seenWeight = 0;
    const summary = c.forEachBranch((_state, weight) => {
      branches++;
      seenWeight += weight;
    });

    expect(summary.exact).toBe(true);
    expect(summary.branches).toBe(1);
    expect(branches).toBe(1);
    expect(seenWeight).toBeCloseTo(1, 12);
  });
});

describe("conditional gates produce a weighted mixture", () => {
  // q0 = |+>, then X on q1 when q0 measures 1. The result is an even mixture
  // of |00> and |11>; reading a single collapsed run would report one of them
  // at 100%.
  const build = () => {
    const c = new Circuit(2, 0);
    c.addGate(Gate.Hadamard(), [0]);
    c.addConditionalGate(Gate.PauliX(), [1], { qubit: 0, value: 1 });
    return c;
  };

  it("visits both branches with weights summing to 1", () => {
    const summary = build().forEachBranch(() => {});
    expect(summary.exact).toBe(true);
    expect(summary.branches).toBe(2);
    expect(exact(build, 2).weight).toBeCloseTo(1, 12);
  });

  it("reports 50/50 across the two outcomes", () => {
    const { probs } = exact(build, 2);
    expect(probs[0]).toBeCloseTo(0.5, 12);
    expect(probs[3]).toBeCloseTo(0.5, 12);
    expect(probs[1]).toBeCloseTo(0, 12);
    expect(probs[2]).toBeCloseTo(0, 12);
  });

  it("prunes branches that cannot occur", () => {
    // q0 is |0> with certainty, so the value=1 branch has zero weight.
    const c = new Circuit(2, 0);
    c.addConditionalGate(Gate.PauliX(), [1], { qubit: 0, value: 1 });
    expect(c.forEachBranch(() => {}).branches).toBe(1);
  });
});

describe("exact enumeration agrees with repeated sampling", () => {
  const cases: Array<[string, () => Circuit, number]> = [
    [
      "conditional rotation on a biased control",
      () => {
        const c = new Circuit(2, 0);
        c.addGate(Gate.RY(2 * Math.acos(Math.sqrt(0.3))), [0]);
        c.addConditionalGate(Gate.RY(0.9), [1], { qubit: 0, value: 1 });
        return c;
      },
      2,
    ],
    [
      "conditional followed by further unitary evolution",
      () => {
        const c = new Circuit(3, 0);
        c.addGate(Gate.Hadamard(), [0]);
        c.addConditionalGate(Gate.RX(1.3), [1], { qubit: 0, value: 1 });
        c.addGate(Gate.Hadamard(), [2]);
        c.addGate(Gate.CNOT(), [1, 2]);
        return c;
      },
      3,
    ],
    [
      "two conditionals",
      () => {
        const c = new Circuit(3, 0);
        c.addGate(Gate.Hadamard(), [0]);
        c.addGate(Gate.RY(1.1), [1]);
        c.addConditionalGate(Gate.RY(0.7), [2], { qubit: 0, value: 1 });
        c.addConditionalGate(Gate.RZ(0.4), [2], { qubit: 1, value: 0 });
        c.addGate(Gate.Hadamard(), [2]);
        return c;
      },
      3,
    ],
  ];

  it.each(cases)("%s", (_name, build, n) => {
    const e = exact(build, n);
    const mc = monteCarlo(build, n, 40000);

    expect(e.weight).toBeCloseTo(1, 9);
    e.probs.forEach((p, i) => {
      expect(Math.abs(p - mc.probs[i])).toBeLessThan(0.03);
    });
    e.bloch.forEach((vector, q) => {
      vector.forEach((component, axis) => {
        expect(Math.abs(component - mc.bloch[q][axis])).toBeLessThan(0.04);
      });
    });
  });

  it("leaves measured qubits in a physically mixed state", () => {
    const build = () => {
      const c = new Circuit(2, 0);
      c.addGate(Gate.RY(2 * Math.acos(Math.sqrt(0.3))), [0]);
      c.addConditionalGate(Gate.RY(0.9), [1], { qubit: 0, value: 1 });
      return c;
    };
    for (const vector of exact(build, 2).bloch) {
      const r = Math.hypot(...vector);
      // A mixed single-qubit state sits strictly inside the Bloch sphere.
      expect(r).toBeLessThanOrEqual(1 + 1e-12);
    }
  });
});

describe("branch cap", () => {
  const manyConditionals = () => {
    const c = new Circuit(3, 0);
    for (let i = 0; i < 3; i++) c.addGate(Gate.Hadamard(), [i]);
    for (let i = 0; i < 6; i++) {
      c.addConditionalGate(Gate.PauliX(), [2], { qubit: i % 2, value: 1 });
    }
    return c;
  };

  it("falls back to sampling when 2^k exceeds the cap", () => {
    const summary = manyConditionals().forEachBranch(() => {}, {
      maxBranches: 8,
      fallbackSamples: 50,
    });
    expect(summary.exact).toBe(false);
    expect(summary.branches).toBe(50);
  });

  it("enumerates exactly when the cap allows", () => {
    const summary = manyConditionals().forEachBranch(() => {}, {
      maxBranches: 4096,
    });
    expect(summary.exact).toBe(true);
  });

  it("counts conditional gates", () => {
    expect(manyConditionals().conditionalCount()).toBe(6);
    const plain = new Circuit(2, 0);
    plain.addGate(Gate.Hadamard(), [0]);
    expect(plain.conditionalCount()).toBe(0);
  });
});

describe("a mixture is not a superposition", () => {
  it("matches a Bell state's basis probabilities but not its coherence", () => {
    const mixture = exact(() => {
      const c = new Circuit(2, 0);
      c.addGate(Gate.Hadamard(), [0]);
      c.addConditionalGate(Gate.PauliX(), [1], { qubit: 0, value: 1 });
      return c;
    }, 2);

    const bell = exact(() => {
      const c = new Circuit(2, 0);
      c.addGate(Gate.Hadamard(), [0]);
      c.addGate(Gate.CNOT(), [0, 1]);
      return c;
    }, 2);

    // Indistinguishable in the computational basis...
    mixture.probs.forEach((p, i) => expect(p).toBeCloseTo(bell.probs[i], 12));
    // ...and both leave each qubit maximally mixed.
    for (const vector of [...mixture.bloch, ...bell.bloch]) {
      expect(Math.hypot(...vector)).toBeCloseTo(0, 12);
    }
    // The branch structure is what tells them apart: the mixture is reached
    // through two measurement outcomes, the Bell state through one.
    expect(mixture.branches).toBe(2);
    expect(bell.branches).toBe(1);
  });
});
