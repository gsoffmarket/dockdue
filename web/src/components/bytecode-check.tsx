"use client";

import { useEffect, useState } from "react";
import { createPublicClient, http, keccak256 } from "viem";
import { copy } from "@/copy";
import { aevum, deployment } from "@/lib/aevum";
import { StatusMark } from "./status-mark";

/// BytecodeCheck re-hashes the live contract code from the visitor's browser and compares it with the
/// hash recorded after `pnpm verify:bytecode` matched it against this commit's build.
export function BytecodeCheck() {
  const [state, setState] = useState<"checking" | "match" | "mismatch">("checking");
  useEffect(() => {
    const coreInfo = deployment.core;
    if (!coreInfo) return;
    createPublicClient({ chain: aevum, transport: http() })
      .getCode({ address: coreInfo.address })
      .then((code) => setState(code && keccak256(code) === coreInfo.runtimeCodeHash ? "match" : "mismatch"))
      .catch(() => setState("mismatch"));
  }, []);
  const f = copy.proof.facts;
  if (state === "checking") return <StatusMark tone="waiting" label={f.bytecodePending} />;
  return state === "match" ? <StatusMark tone="paid" label={f.bytecodeMatch} /> : <StatusMark tone="held" label={f.bytecodeMismatch} />;
}
