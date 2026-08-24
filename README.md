<h1 align="center">
QSim - Quantum Simulator
</h1>

<div align="center">

[![Vite](https://img.shields.io/badge/Vite+React+TypeScript-purple?logo=vite&logoColor=white)](https://vite.dev/)
[![Vercel Deploy](https://deploy-badge.vercel.app/vercel/reactions-demo?name=Production)](https://quantumsimulator.in/)
[![License](https://img.shields.io/badge/License-Apache%202.0-3c60b1.svg?logo=opensourceinitiative&logoColor=white)](./LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.17154174.svg)](https://doi.org/10.5281/zenodo.17154174)

</div>

![Homepage](.github/screenshots/homepage.png)

## Description

QSim is a web application to design, simulate, and visualize quantum circuits. Build circuits with common quantum gates, run simulations, inspect probabilities/counts, and see single-qubit states on Bloch spheres. It’s aimed at learners and enthusiasts for interactive experimentation.

## Features

- Circuit Builder UI with gate palette
  - Supported gates: Hadamard, PauliX, PauliY, PauliZ, RX, RY, RZ, CNOT, Swap, Toffoli, ControlledPhaseShift, Oracle, Diffusion
  - Visual circuit grid with per-qubit timeline, pagination, status bar, and accessible controls
  - Robust gate validation with clear error messages (arity, ranges, distinct multi‑qubit targets, conditional overlap checks)
  - Conditional gates (measure a qubit and apply only if outcome matches)
- Simulation
  - Probabilities and measurement counts via configurable shots
  - Per-qubit Bloch sphere parameters (computed from reduced single‑qubit expectations)
  - Exact handling of mid‑circuit measurement: conditional gates are enumerated
    over all measurement branches rather than sampled from a single run
  - Sparse-state engine with defensive arity assertions and range checks
  - Optional per‑step normalization for robustness (configurable)
- Persistence and portability
  - Save/Load from browser storage
  - Import/Export circuits as JSON
  - Export circuit diagram as PNG
  - Export amplitudes as CSV
  - Shareable URL generation

## Getting Started

### Prerequisites

- Node.js 18 or higher
- npm (or yarn/pnpm)

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/neuralsorcerer/qsim.git
   ```

2. Navigate to the project directory:

   ```bash
   cd qsim
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

### Running the Application (Development)

1. Start the development server:

   ```bash
   npm run dev
   ```

2. Open your browser and navigate to: [http://localhost:5173](http://localhost:5173)

### Linting

```bash
npm run lint
```

### Tests

```bash
npm test          # single run
npm run test:watch
```

The suite covers the simulator: gate matrices are checked for unitarity, the
qubit-ordering convention is pinned down gate by gate, known circuits (Bell,
GHZ, one exact Grover iteration) are checked against their analytic results,
and validation and measurement behaviour have regression tests. Two property
tests do the heavy lifting:

- **Differential** — 300 randomized circuits are run through both the sparse
  engine and a second, deliberately independent dense simulator written from
  the textbook matrices, and every amplitude is compared.
- **Mixture** — exact measurement-branch enumeration is checked against the
  distribution and Bloch vectors obtained by running the circuit 40,000 times.

Both use a fixed seed, so a failure reproduces exactly.

### Building for Production

```bash
npm run build
```

- The production build will be output to the `dist/` directory.

### Preview the Production Build

```bash
npm run preview
```

This serves the contents of `dist/` locally for verification.

## Performance and limits

- Simulation memory/time grows as O(2^n). Very large n or deep circuits can hang a tab.
- Qubit count is capped at 30, since state indices use 32-bit integer bit arithmetic.
- Before running very large configurations, the app asks for confirmation (state size ≥ 2^18 or depth > 128).
- Wide global operators (Oracle/Diffusion) impact performance more than local 1–2 qubit gates.

## Environment Variables

- Optional:
  - `VITE_DEBUG`: set to `true` to enable additional debug logging in the app.
  - `VITE_NORMALIZE_EACH_STEP`: set to `false` to skip normalization after each gate for performance. Defaults to `true` for robustness. Measurements always renormalize.

Create a `.env` or `.env.local` file at the project root, for example:

```bash
VITE_DEBUG=true
VITE_NORMALIZE_EACH_STEP=true
```

## Notes on correctness and safety

- Defensive arity assertions: a k‑qubit gate must target exactly k qubits (derived from matrix size 2^k).
- Multi‑qubit gates require distinct target qubits; conditional qubit cannot overlap targets.
- Input ranges are validated (qubit indices and initial basis state), including a rejection of
  non‑integer indices, which the bit arithmetic would otherwise silently truncate.

### Conditional gates and mixed states

A conditional gate measures a qubit, so a circuit that uses one does not end in
a single state — it ends in a *mixture* over the measurement outcomes. Running
such a circuit once and reading off whichever branch happened to be taken would
misreport the distribution, so the simulator instead enumerates every branch and
weights it by its probability. With k conditional gates that is up to 2^k
branches; past a cap of 1024 the circuit is sampled over repeated runs instead
and the results are labelled as estimated.

Two consequences are worth knowing:

- Bloch radii shrink below 1 for qubits left in a mixed state. That is real
  physics, not a rendering artifact.
- A mixture has no amplitude vector, so the CSV export reports probabilities
  only and leaves the real, imaginary, and phase columns empty.

Circuits without conditional gates are unaffected: they have exactly one branch,
and amplitudes are exported as usual.

### Qubit ordering convention

The first entry of a gate's qubit list is the **least significant bit** of that gate's matrix index.
In practice this means the arguments read in the natural order:

- `CNOT` on `[c, t]` — `c` is the control, `t` is the target.
- `Toffoli` on `[c1, c2, t]` — `c1` and `c2` are the controls, `t` is the target.
- `Oracle`/`Diffusion` on `[q0, q1, ...]` — the marked state is indexed with `q0` as its lowest bit.

Basis states are displayed most‑significant‑qubit first, so in `|q2 q1 q0⟩` the rightmost character
is qubit 0 — the same qubit the per‑qubit bit toggles and Bloch spheres label `q0`.

## Citation

If you use this in your work and wish to refer to it, please use the following BibTeX entry.
```bibtex
@software{sarkar_2025_17154174,
  author       = {Sarkar, Soumyadip},
  title        = {QSim - Quantum Simulator},
  year         = 2025,
  publisher    = {GitHub},
  doi          = {10.5281/zenodo.17154174},
  url          = {https://doi.org/10.5281/zenodo.17154174},
}
```

## License

This project is licensed under the Apache License - see the [LICENSE](LICENSE) file for details.
