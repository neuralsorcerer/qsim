/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { Gate } from "./Gate";
import { SparseQuantumState, MAX_QUBITS } from "./SparseQuantumState";
import { DEBUG } from "../config";

interface GateOperation {
  gate: Gate;
  qubits: number[];
  condition?: { qubit: number; value: number };
}

// Ceiling on exact measurement-branch enumeration (2^k for k conditional
// gates). Past this the circuit is sampled instead.
export const DEFAULT_MAX_BRANCHES = 1024;

export class Circuit {
  numQubits: number;
  operations: GateOperation[] = [];
  initialBasisState: number;

  constructor(numQubits: number, initialBasisState: number = 0) {
    if (
      !Number.isInteger(numQubits) ||
      numQubits < 1 ||
      numQubits > MAX_QUBITS
    ) {
      throw new Error(
        `Number of qubits must be an integer between 1 and ${MAX_QUBITS}, received ${numQubits}.`
      );
    }
    const maxIndex = (1 << numQubits) - 1;
    if (
      !Number.isInteger(initialBasisState) ||
      initialBasisState < 0 ||
      initialBasisState > maxIndex
    ) {
      throw new Error(
        `Initial basis state out of range. Expected 0..${maxIndex}, received ${initialBasisState}.`
      );
    }
    this.numQubits = numQubits;
    this.initialBasisState = initialBasisState;
  }

  private static gateArity(gate: Gate): number {
    const size = gate.size;
    const k = Math.log2(size);
    if (!Number.isFinite(k) || Math.round(k) !== k) {
      throw new Error(`Invalid gate size: ${size}. Expected power of 2.`);
    }
    return k;
  }

  private static validateArity(gate: Gate, qubits: number[]): void {
    const arity = Circuit.gateArity(gate);
    if (qubits.length !== arity) {
      throw new Error(
        `Gate expects ${arity} qubit(s), received ${qubits.length}.`
      );
    }
    if (arity > 1) {
      const uniq = new Set(qubits);
      if (uniq.size !== qubits.length) {
        throw new Error(
          `Multi-qubit gate requires distinct target qubits; received ${qubits.join(
            ","
          )}.`
        );
      }
    }
  }

  private validateQubitRange(qubits: number[]): void {
    // Non-integer indices would be silently truncated by the bit shifts in the
    // state engine, so they are rejected here rather than acting on the wrong
    // qubit. Report every offending index, not just the largest one.
    const invalid = qubits.filter(
      (q) => !Number.isInteger(q) || q < 0 || q >= this.numQubits
    );
    if (invalid.length > 0) {
      throw new Error(
        `Qubit index out of range (Expected 0..${
          this.numQubits - 1
        }, Provided: ${invalid.join(", ")})`
      );
    }
  }

  addGate(gate: Gate, qubits: number[]): void {
    this.validateQubitRange(qubits);
    Circuit.validateArity(gate, qubits);

    if (DEBUG) {
      console.log(`Adding gate: ${gate.constructor.name} to qubits: ${qubits}`);
    }

    this.operations.push({ gate, qubits });
  }

  addConditionalGate(
    gate: Gate,
    qubits: number[],
    condition: { qubit: number; value: number }
  ): void {
    this.validateQubitRange(qubits);
    if (
      !Number.isInteger(condition.qubit) ||
      condition.qubit < 0 ||
      condition.qubit >= this.numQubits
    ) {
      throw new Error(
        `Condition qubit out of range (Expected 0..${
          this.numQubits - 1
        }, Received: ${condition.qubit})`
      );
    }
    if (qubits.includes(condition.qubit)) {
      throw new Error(
        `Conditional qubit must be distinct from target qubits; received overlap at q${condition.qubit}.`
      );
    }
    Circuit.validateArity(gate, qubits);

    if (DEBUG) {
      console.log(
        `Adding conditional gate: ${gate.constructor.name} to qubits: ${qubits} under condition: qubit ${condition.qubit} = ${condition.value}`
      );
    }
    this.operations.push({ gate, qubits, condition });
  }

  conditionalCount(): number {
    return this.operations.reduce((n, op) => n + (op.condition ? 1 : 0), 0);
  }

  /**
   * Visit the measurement branches of this circuit, each with its weight.
   *
   * A conditional gate measures a qubit, so a circuit containing one has no
   * single final state - it has a mixture. Enumerating the branches with
   * their exact weights yields the true distribution; running the circuit
   * once and reading off whichever branch happened to be taken does not.
   * With no conditional gates there is exactly one branch of weight 1, which
   * is the ordinary unitary case.
   *
   * k conditional gates produce at most 2^k branches. Beyond `maxBranches`
   * that is no longer tractable, so the circuit is instead sampled by running
   * it `fallbackSamples` times and `exact` comes back false.
   */
  forEachBranch(
    visit: (state: SparseQuantumState, weight: number) => void,
    options: { maxBranches?: number; fallbackSamples?: number } = {}
  ): { exact: boolean; branches: number } {
    const maxBranches = options.maxBranches ?? DEFAULT_MAX_BRANCHES;
    const conditionals = this.conditionalCount();

    if (conditionals > 0 && 2 ** conditionals > maxBranches) {
      const samples = Math.max(1, options.fallbackSamples ?? maxBranches);
      for (let i = 0; i < samples; i++) {
        visit(this.run(), 1 / samples);
      }
      return { exact: false, branches: samples };
    }

    let branches = 0;

    const walk = (
      state: SparseQuantumState,
      from: number,
      weight: number
    ): void => {
      for (let i = from; i < this.operations.length; i++) {
        const op = this.operations[i];
        if (!op.condition) {
          state.applyGate(op.gate, op.qubits);
          continue;
        }

        const { qubit, value } = op.condition;
        const { p0, p1 } = state.branchProbabilities(qubit);
        for (const outcome of [0, 1] as const) {
          const probability = outcome === 0 ? p0 : p1;
          if (probability <= 0) continue;
          // Each outcome continues from its own copy of the pre-measurement
          // state, so the two branches cannot disturb one another.
          const branch = state.clone();
          branch.collapseTo(qubit, outcome);
          if (outcome === value) {
            branch.applyGate(op.gate, op.qubits);
          }
          walk(branch, i + 1, weight * probability);
        }
        return;
      }

      branches++;
      visit(state, weight);
    };

    walk(new SparseQuantumState(this.numQubits, this.initialBasisState), 0, 1);
    return { exact: true, branches };
  }

  run(): SparseQuantumState {
    const state = new SparseQuantumState(
      this.numQubits,
      this.initialBasisState
    );
    if (DEBUG) {
      console.log(
        `Running the circuit with ${this.operations.length} operations...`
      );
    }

    for (const op of this.operations) {
      try {
        if (op.condition) {
          if (DEBUG) {
            console.log(
              `Measuring qubit ${op.condition.qubit} to check condition...`
            );
          }
          const measurement = state.measure(op.condition.qubit);
          if (DEBUG) {
            console.log(
              `Measured value: ${measurement} (Condition: qubit ${op.condition.qubit} = ${op.condition.value})`
            );
          }

          if (measurement === op.condition.value) {
            if (DEBUG) {
              console.log(
                `Condition met. Applying conditional gate: ${op.gate.constructor.name} on qubits: ${op.qubits}`
              );
            }

            state.applyGate(op.gate, op.qubits);
          } else {
            if (DEBUG) {
              console.log(
                `Condition not met. Skipping gate: ${op.gate.constructor.name}`
              );
            }
          }
        } else {
          if (DEBUG) {
            console.log(
              `Applying gate: ${op.gate.constructor.name} on qubits: ${op.qubits}`
            );
          }

          state.applyGate(op.gate, op.qubits);
        }
      } catch (error) {
        console.error(
          `Error while running gate ${op.gate.constructor.name}:`,
          error
        );
        throw error;
      }
    }

    if (DEBUG) {
      console.log(`Circuit execution complete. Returning final state.`);
    }
    return state;
  }
}
