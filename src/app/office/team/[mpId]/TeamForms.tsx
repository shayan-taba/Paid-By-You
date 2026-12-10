"use client";

import { useState, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import { addStaff, removeStaff, type ActionResult } from "@/app/office/actions";

export function AddStaffForm({ mpId }: { mpId: string }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      action={(form) =>
        start(async () => {
          const r = await addStaff(mpId, form);
          setResult(r);
        })
      }
      className="flex max-w-xl flex-col gap-3"
    >
      <TextField name="name" label="Their name" required autoComplete="off" />
      <TextField
        name="email"
        type="email"
        label="Their work email address"
        required
        autoComplete="off"
      />
      {result && (
        <Alert severity={result.ok ? "success" : "error"}>
          {result.ok ? result.message : result.error}
        </Alert>
      )}
      <div>
        <Button type="submit" variant="contained" loading={pending} className="min-h-11">
          Add
        </Button>
      </div>
    </form>
  );
}

export function RemoveStaffButton({
  mpId,
  userId,
  name,
}: {
  mpId: string;
  userId: string;
  name: string;
}) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  if (result?.ok) return <span className="text-[0.9375rem]">{result.message}</span>;
  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        size="small"
        loading={pending}
        aria-label={`Remove ${name}`}
        onClick={() => start(async () => setResult(await removeStaff(mpId, userId)))}
      >
        Remove
      </Button>
      {result && !result.ok && <span className="text-sm text-[#8A1C1C]">{result.error}</span>}
    </span>
  );
}
