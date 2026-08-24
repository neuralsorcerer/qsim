/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { ComplexNumber } from "./Complex";
import { Gate } from "./Gate";
import { DEBUG } from "../config";
import { NORMALIZE_EACH_STEP } from "../config";

// State indices are manipulated with 32-bit integer bit operations, so
// (1 << numQubits) must stay within a signed 32-bit integer.
export const MAX_QUBITS = 30;

export class SparseQuantumState {
  numQubits: number;
  amplitudes: Map<number, ComplexNumber>;
  normalizeEachStep: boolean;

  constructor(
    numQubits: number,
    initialBasisState: number = 0,
    normalizeEachStep?: boolean
  ) {
    if (
      !Number.isInteger(numQubits) ||
      numQubits < 1 ||
      numQubits > MAX_QUBITS
    ) {
      throw new Error(
        `Number of qubits must be an integer between 1 and ${MAX_QUBITS}, received ${numQubits}.`
      );
    }
    this.numQubits = numQubits;
    this.amplitudes = new Map();
    this.normalizeEachStep =
      normalizeEachStep === undefined ? NORMALIZE_EACH_STEP : normalizeEachStep;
    const maxIndex = (1 << numQubits) - 1;
    if (initialBasisState < 0 || initialBasisState > maxIndex) {
      throw new Error(
        `Initial basis state out of range. Expected 0..${maxIndex}, received ${initialBasisState}.`
      );
    }
    this.amplitudes.set(initialBasisState, new ComplexNumber(1, 0));
    if (DEBUG) {
      console.log(
        `Initialized quantum state with ${numQubits} qubits at |${initialBasisState
          .toString(2)
          .padStart(numQubits, "0")}⟩.`
      );
    }
  }

  private validateTargets(gate: Gate, targetQubits: number[]): void {
    const arity = Math.log2(gate.size);
    if (!Number.isInteger(arity)) {
      throw new Error(`Invalid gate size: ${gate.size}. Expected power of 2.`);
    }
    if (targetQubits.length !== arity) {
      throw new Error(
        `Gate expects ${arity} qubit(s), received ${targetQubits.length}.`
      );
    }
    for (const q of targetQubits) {
      // Non-integer indices would be silently truncated by the bit shifts
      // below, so reject them rather than acting on the wrong qubit.
      if (!Number.isInteger(q) || q < 0 || q >= this.numQubits) {
        throw new Error(
          `Qubit index out of range. Expected 0..${
            this.numQubits - 1
          }, received ${q}.`
        );
      }
    }
    if (new Set(targetQubits).size !== targetQubits.length) {
      throw new Error(
        `Multi-qubit gate requires distinct target qubits; received ${targetQubits.join(
          ","
        )}.`
      );
    }
  }

  applyGate(gate: Gate, targetQubits: number[]): void {
    this.validateTargets(gate, targetQubits);

    const newAmplitudes = new Map<number, ComplexNumber>();
    const numTargetStates = 1 << targetQubits.length;
    if (DEBUG) {
      console.log(
        `Applying ${gate.constructor.name} to qubits ${targetQubits}`
      );
    }

    for (const [stateIndex, amplitude] of this.amplitudes.entries()) {
      // A zero amplitude contributes nothing; skipping it also stops it from
      // seeding a whole row of zero entries in the new map.
      if (amplitude.re === 0 && amplitude.im === 0) continue;

      let basisIndex = 0;
      for (let k = 0; k < targetQubits.length; k++) {
        const bit = (stateIndex >> targetQubits[k]) & 1;
        basisIndex |= bit << k;
      }
      for (let i = 0; i < numTargetStates; i++) {
        const gateElement = gate.matrix.get([i, basisIndex]);
        if (gateElement.re === 0 && gateElement.im === 0) continue;

        const newStateIndex = this.applyGateToBasisState(
          stateIndex,
          targetQubits,
          i
        );
        const product = amplitude.mul(
          ComplexNumber.fromMathJSComplex(gateElement)
        );

        if (DEBUG) {
          console.log(
            `\tTransition: |${stateIndex
              .toString(2)
              .padStart(this.numQubits, "0")}⟩ -> |${newStateIndex
              .toString(2)
              .padStart(
                this.numQubits,
                "0"
              )}⟩ with amplitude ${product.toString()}`
          );
        }

        if (!newAmplitudes.has(newStateIndex)) {
          newAmplitudes.set(newStateIndex, product);
        } else {
          newAmplitudes.set(
            newStateIndex,
            newAmplitudes.get(newStateIndex)!.add(product)
          );
        }
      }
    }

    // Drop amplitudes that cancelled to exactly zero. Every reader treats a
    // missing key as zero, so this is numerically a no-op, but without it the
    // map only ever grows and the state degrades to a dense 2^n vector.
    for (const [stateIndex, value] of newAmplitudes) {
      if (value.re === 0 && value.im === 0) {
        newAmplitudes.delete(stateIndex);
      }
    }

    this.amplitudes = newAmplitudes;
    if (this.normalizeEachStep) {
      this.normalize();
    }

    if (DEBUG) {
      console.log(`State after applying ${gate.constructor.name}:`);
      for (const [state, amp] of this.amplitudes.entries()) {
        console.log(
          `|${state
            .toString(2)
            .padStart(this.numQubits, "0")}⟩: ${amp.toString()}`
        );
      }
    }
  }

  applyGateToBasisState(
    stateIndex: number,
    targetQubits: number[],
    targetStateIndex: number
  ): number {
    let newStateIndex = stateIndex;

    for (let i = 0; i < targetQubits.length; i++) {
      const qubit = targetQubits[i];
      const bit = (targetStateIndex >> i) & 1;

      if (bit === 0) {
        newStateIndex &= ~(1 << qubit);
      } else {
        newStateIndex |= 1 << qubit;
      }
    }

    return newStateIndex;
  }

  private assertQubit(qubit: number): void {
    if (!Number.isInteger(qubit) || qubit < 0 || qubit >= this.numQubits) {
      throw new Error(
        `Qubit index out of range. Expected 0..${
          this.numQubits - 1
        }, received ${qubit}.`
      );
    }
  }

  /**
   * Amplitudes are never mutated in place, so the copy can share them; only
   * the map itself needs duplicating.
   */
  clone(): SparseQuantumState {
    const copy = new SparseQuantumState(this.numQubits, 0, this.normalizeEachStep);
    copy.amplitudes = new Map(this.amplitudes);
    return copy;
  }

  /**
   * Normalized probabilities of reading 0 and 1 on `qubit`. Dividing by the
   * measured total rather than assuming a unit norm keeps this correct when
   * normalizeEachStep is disabled.
   */
  branchProbabilities(qubit: number): { p0: number; p1: number } {
    this.assertQubit(qubit);

    let prob0 = 0;
    let prob1 = 0;
    for (const [stateIndex, amplitude] of this.amplitudes.entries()) {
      const prob = amplitude.abs() ** 2;
      if (((stateIndex >> qubit) & 1) === 0) {
        prob0 += prob;
      } else {
        prob1 += prob;
      }
    }

    const total = prob0 + prob1;
    if (total === 0) {
      throw new Error("Measurement error: total probability is zero.");
    }
    return { p0: prob0 / total, p1: prob1 / total };
  }

  /** Project onto `outcome` on `qubit` and renormalize. */
  collapseTo(qubit: number, outcome: 0 | 1): void {
    this.assertQubit(qubit);
    for (const stateIndex of Array.from(this.amplitudes.keys())) {
      if (((stateIndex >> qubit) & 1) !== outcome) {
        this.amplitudes.delete(stateIndex);
      }
    }
    this.normalize();
  }

  measure(qubit: number): number {
    const { p0, p1 } = this.branchProbabilities(qubit);

    let outcome: 0 | 1 = Math.random() < p0 ? 0 : 1;

    // Rounding can place the draw in a branch that carries no amplitude at
    // all (e.g. p0 comes to 1 - 1e-16 while nothing sits in the |1> branch).
    // Collapsing into it would delete every amplitude, so fall back to the
    // branch that actually holds the probability.
    if (outcome === 0 && p0 === 0) {
      outcome = 1;
    } else if (outcome === 1 && p1 === 0) {
      outcome = 0;
    }

    if (DEBUG) {
      console.log(`Measured qubit ${qubit}: outcome ${outcome}`);
    }

    this.collapseTo(qubit, outcome);
    return outcome;
  }

  measureAll(): number[] {
    const measurements: number[] = [];
    for (let qubit = 0; qubit < this.numQubits; qubit++) {
      measurements.push(this.measure(qubit));
    }
    return measurements;
  }

  normalize(): void {
    let norm = 0;
    for (const amplitude of this.amplitudes.values()) {
      norm += amplitude.abs() ** 2;
    }
    norm = Math.sqrt(norm);

    if (norm === 0) {
      throw new Error("Normalization error: total probability is zero.");
    }

    for (const [stateIndex, amplitude] of this.amplitudes.entries()) {
      this.amplitudes.set(
        stateIndex,
        new ComplexNumber(amplitude.re / norm, amplitude.im / norm)
      );
    }
  }
}
