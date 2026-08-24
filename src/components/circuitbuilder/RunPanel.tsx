/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import React from "react";
import QuantumStateVisualizer from "../QuantumStateVisualizer";
import { Button } from "../Button";

const MAX_SHOTS = 1_000_000;

export type RunPanelProps = {
  numQubits: number;
  results: number[] | null;
  counts: number[] | null;
  qubitStates: { theta: number; phi: number; ez: number; r: number }[];
  runInfo: { exact: boolean; branches: number } | null;
  numShots: number;
  setNumShots: (v: number) => void;
  onRun: () => void;
  canExportCSV: boolean;
  onExportCSV: () => void;
};

const RunPanel: React.FC<RunPanelProps> = ({
  numQubits,
  results,
  counts,
  qubitStates,
  runInfo,
  numShots,
  setNumShots,
  onRun,
  canExportCSV,
  onExportCSV,
}) => {
  return (
    <section aria-labelledby="run-title" className="space-y-3">
      <div className="flex items-end gap-3 flex-wrap">
        <h2 id="run-title" className="text-lg font-semibold text-foreground">
          Run simulation
        </h2>
        <label className="text-sm text-muted-foreground">
          Shots
          <input
            type="number"
            min={1}
            max={MAX_SHOTS}
            className="ml-2 border rounded px-2 py-1 w-24 bg-background text-foreground"
            value={numShots}
            onChange={(e) => {
              let v = parseInt(e.target.value, 10);
              if (!Number.isFinite(v)) v = 1;
              // Sampling is a tight loop over the shot count, so an unbounded
              // value entered here would lock up the tab.
              v = Math.max(1, Math.min(MAX_SHOTS, v));
              setNumShots(v);
            }}
          />
        </label>
        <Button onClick={onRun} title="Run the circuit">
          Run
        </Button>
        <Button
          variant="outline"
          onClick={onExportCSV}
          disabled={!canExportCSV}
          aria-disabled={!canExportCSV}
          title="Export amplitudes CSV (run first)"
        >
          Export CSV
        </Button>
      </div>

      {runInfo && runInfo.branches > 1 && (
        <div
          role="note"
          className="p-3 rounded-md border text-sm border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-900/40 dark:bg-sky-900/20 dark:text-sky-200"
        >
          {runInfo.exact ? (
            <>
              This circuit measures a qubit, so it ends in a mixture rather than
              a single state. Probabilities and Bloch vectors below are averaged
              over all {runInfo.branches.toLocaleString()} measurement branches,
              weighted by how likely each one is. A mixture has no amplitude
              vector, so the CSV export reports probabilities only.
            </>
          ) : (
            <>
              This circuit has too many measurement branches to enumerate
              exactly, so the results below are estimated from{" "}
              {runInfo.branches.toLocaleString()} sampled runs and will shift
              slightly each time. Increase the shot count for a steadier
              estimate.
            </>
          )}
        </div>
      )}

      {results && (
        <QuantumStateVisualizer
          numQubits={numQubits}
          results={results}
          counts={counts}
          qubitStates={qubitStates}
        />
      )}
    </section>
  );
};

export default RunPanel;
