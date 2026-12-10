"use client";

import { useState, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import { withdrawAnswer, type ActionResult } from "@/app/office/actions";

/** Withdraws the published answer. The page then shows that it was withdrawn, and why. */
export function WithdrawForm({
  invitationId,
  answerId,
}: {
  invitationId: string;
  answerId: number;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <Button size="small" onClick={() => setOpen(true)}>
        Withdraw the published answer
      </Button>
    );
  }
  return (
    <div className="flex max-w-xl flex-col gap-3">
      <TextField
        label="Reason, shown publicly"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        helperText={`${reason.length}/300. The answer is replaced by a note that it was withdrawn.`}
        slotProps={{ htmlInput: { maxLength: 300 } }}
        multiline
      />
      {result && (
        <Alert severity={result.ok ? "success" : "error"}>
          {result.ok ? result.message : result.error}
        </Alert>
      )}
      <div className="flex gap-3">
        <Button
          variant="outlined"
          loading={pending}
          className="min-h-11"
          onClick={() =>
            start(async () => setResult(await withdrawAnswer(invitationId, answerId, reason)))
          }
        >
          Withdraw
        </Button>
        <Button className="min-h-11" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
