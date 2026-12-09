"use client";

import { useActionState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { sendCode, verifyCode, type SignInState } from "./actions";

export function SignInForm({ next }: { next: string }) {
  const [emailState, emailAction, sending] = useActionState<SignInState, FormData>(sendCode, {
    step: "email",
  });
  const [codeState, codeAction, verifying] = useActionState<SignInState, FormData>(verifyCode, {
    step: "email",
  });

  const awaitingCode = emailState.step === "code";
  const email = emailState.step === "code" ? emailState.email : "";

  if (!awaitingCode) {
    return (
      <form action={emailAction} noValidate>
        <Stack spacing={2}>
          <TextField
            name="email"
            type="email"
            label="Official or delegated email address"
            autoComplete="email"
            required
            fullWidth
          />
          {emailState.error && <Alert severity="error">{emailState.error}</Alert>}
          <Button type="submit" variant="contained" loading={sending}>
            Email me a code
          </Button>
        </Stack>
      </form>
    );
  }

  return (
    <form action={codeAction} noValidate>
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <Stack spacing={2}>
        <Typography>
          If {email} is registered, we have sent it a 6-digit code. It expires in 15 minutes.
        </Typography>
        <TextField
          name="token"
          label="6-digit code"
          autoComplete="one-time-code"
          required
          fullWidth
          slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]{6}", maxLength: 6 } }}
        />
        {codeState.error && <Alert severity="error">{codeState.error}</Alert>}
        <Button type="submit" variant="contained" loading={verifying}>
          Sign in
        </Button>
      </Stack>
    </form>
  );
}
