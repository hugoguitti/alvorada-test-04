"use client";

import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  FormControl,
  FormControlLabel,
  FormGroup,
  FormLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState, type FormEvent } from "react";
import type { ExpenseInput, Participant } from "../api/ledger-api";
import { parseMoneyToCents } from "../helpers/money";

const expenseIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,9}$/;
const expenseIdHint =
  "Use 1 to 10 characters (A-Z, a-z, 0-9, hyphens, or underscores). Start with a letter or digit.";

interface Props {
  participants: Participant[];
  disabled: boolean;
  registering: boolean;
  onRegister: (expense: ExpenseInput) => Promise<void>;
}

function ErrorAlert({ message }: { message: string }) {
  const lines = message.split("\n");
  if (lines.length === 1) return <Alert severity="error">{message}</Alert>;

  return (
    <Alert severity="error">
      <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
        {lines.map((line, index) => (
          <li key={`${index}-${line}`}>{line}</li>
        ))}
      </Box>
    </Alert>
  );
}

export function ExpenseForm({
  participants,
  disabled,
  registering,
  onRegister,
}: Props) {
  const [expenseId, setExpenseId] = useState("");
  const [invalidId, setInvalidId] = useState(false);
  const [amount, setAmount] = useState("");
  const [payerId, setPayerId] = useState("");
  const [beneficiaryIds, setBeneficiaryIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const id = expenseId.trim();
    if (!expenseIdPattern.test(id)) {
      setInvalidId(true);
      return;
    }

    if (!payerId) {
      setError("Select a payer.");
      return;
    }
    const amountInCents = parseMoneyToCents(amount);
    if (amountInCents === null) {
      setError("Enter a positive amount with up to two decimal places.");
      return;
    }
    if (beneficiaryIds.length === 0) {
      setError("Select at least one beneficiary.");
      return;
    }

    try {
      await onRegister({ id, payerId, amountInCents, beneficiaryIds });
      setExpenseId("");
      setAmount("");
      setPayerId("");
      setBeneficiaryIds([]);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not record the expense.",
      );
    }
  }

  return (
    <Card
      component="section"
      variant="outlined"
      aria-labelledby="expense-form-title"
    >
      <CardHeader
        title={
          <Typography id="expense-form-title" component="h2" variant="h6">
            New expense
          </Typography>
        }
      />
      <CardContent>
        <Stack component="form" onSubmit={handleSubmit} spacing={2}>
          <TextField
            id="expense-id"
            name="expenseId"
            label="Expense ID"
            placeholder="e.g. E1"
            value={expenseId}
            onChange={(event) => {
              setExpenseId(event.target.value);
              setInvalidId(false);
            }}
            error={invalidId}
            helperText={
              invalidId ? `Invalid ID. ${expenseIdHint}` : expenseIdHint
            }
            slotProps={{
              formHelperText: { "aria-live": "polite" },
            }}
            required
            disabled={disabled}
          />
          <TextField
            id="expense-amount"
            name="amount"
            label="Amount ($)"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            slotProps={{ htmlInput: { inputMode: "decimal" } }}
            required
            disabled={disabled}
          />
          <TextField
            id="expense-payer"
            name="payerId"
            label="Payer"
            value={payerId}
            onChange={(event) => setPayerId(event.target.value)}
            select
            slotProps={{
              select: { native: true },
              inputLabel: { shrink: true },
            }}
            required
            disabled={disabled}
          >
            <option value="" disabled>
              Select a participant
            </option>
            {participants.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </TextField>
          <FormControl component="fieldset" disabled={disabled}>
            <FormLabel component="legend">Who shares this expense?</FormLabel>
            <FormGroup row>
              {participants.map(({ id, name }) => (
                <FormControlLabel
                  key={id}
                  label={name}
                  control={
                    <Checkbox
                      name="beneficiaryId"
                      value={id}
                      checked={beneficiaryIds.includes(id)}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setBeneficiaryIds((previous) =>
                          checked
                            ? [...previous, id]
                            : previous.filter(
                                (beneficiaryId) => beneficiaryId !== id,
                              ),
                        );
                      }}
                    />
                  }
                />
              ))}
            </FormGroup>
          </FormControl>
          {error && <ErrorAlert message={error} />}
          <Button type="submit" variant="contained" disabled={disabled}>
            {registering ? "Recording…" : "Record expense"}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
