"use client";

import {
  Alert,
  AppBar,
  Avatar,
  Button,
  Card,
  CardActions,
  CardContent,
  CardHeader,
  Chip,
  Container,
  Grid,
  List,
  ListItem,
  ListItemText,
  Skeleton,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { ExpenseForm } from "./components/expense-form";
import {
  createExpense,
  getLedger,
  reverseExpense,
  type ExpenseInput,
  type Ledger,
} from "./api/ledger-api";
import { formatCentsToDollars } from "./helpers/money";

type Action = { kind: "record" } | { kind: "reverse"; id: string };

function errorMessage(cause: unknown) {
  return cause instanceof Error
    ? cause.message
    : "An unexpected error occurred.";
}

export function LedgerBoard() {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [pending, setPending] = useState<Action | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getLedger(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setLedger(next);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setReadError(errorMessage(cause));
      });
    return () => controller.abort();
  }, []);

  async function refreshLedger() {
    setRefreshing(true);
    setReadError(null);
    try {
      setLedger(await getLedger());
    } catch (cause) {
      setReadError(errorMessage(cause));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRegister(expense: ExpenseInput) {
    setPending({ kind: "record" });
    setActionError(null);
    setStatusMessage("");
    try {
      await createExpense(expense);
      await refreshLedger();
      setStatusMessage("Expense recorded.");
    } finally {
      setPending(null);
    }
  }

  async function handleReverse(id: string) {
    setPending({ kind: "reverse", id });
    setActionError(null);
    setStatusMessage("");
    try {
      const reversal = await reverseExpense(id);
      await refreshLedger();
      setStatusMessage(
        reversal.status === "already_reversed"
          ? "This expense has already been reversed."
          : "Expense reversed.",
      );
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      setPending(null);
    }
  }

  const names = new Map(ledger?.participants.map(({ id, name }) => [id, name]));
  const controlsDisabled = pending !== null || refreshing || readError !== null;

  return (
    <>
      <AppBar position="static">
        <Toolbar>
          <Typography component="h1" variant="h6">
            Expense ledger
          </Typography>
        </Toolbar>
      </AppBar>

      <Container component="main" maxWidth="lg" sx={{ py: 4 }}>
        <Stack spacing={3}>
          {statusMessage && (
            <Alert severity="success" role="status">
              {statusMessage}
            </Alert>
          )}
          {readError && (
            <Alert
              severity="error"
              action={
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => void refreshLedger()}
                >
                  Try again
                </Button>
              }
            >
              {ledger
                ? "Could not refresh the ledger. The balances and history shown may be out of date."
                : readError}
            </Alert>
          )}
          {ledger === null && !readError && (
            <Stack role="status" aria-label="Loading expense ledger">
              <Skeleton variant="rounded" height={120} />
            </Stack>
          )}
          {ledger && (
            <>
              <Stack
                component="section"
                aria-labelledby="balances-title"
                spacing={2}
              >
                <Typography id="balances-title" component="h2" variant="h5">
                  Balances
                </Typography>
                <Grid container spacing={2}>
                  {ledger.balances.map(({ participantId, balanceInCents }) => (
                    <Grid size={{ xs: 12, sm: 4 }} key={participantId}>
                      <Card variant="outlined">
                        <CardHeader
                          avatar={
                            <Avatar aria-hidden="true">{participantId}</Avatar>
                          }
                          title={names.get(participantId) ?? participantId}
                          subheader={
                            balanceInCents === 0
                              ? "Zero balance"
                              : balanceInCents > 0
                                ? "To receive"
                                : "To pay"
                          }
                        />
                        <CardContent>
                          <Typography
                            variant="h5"
                            sx={{ overflowWrap: "anywhere" }}
                            color={
                              balanceInCents < 0
                                ? "error.main"
                                : balanceInCents > 0
                                  ? "success.main"
                                  : "text.primary"
                            }
                          >
                            {formatCentsToDollars(balanceInCents, true)}
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>
                  ))}
                </Grid>
              </Stack>

              <Grid container spacing={3}>
                <Grid size={{ xs: 12, md: 5 }}>
                  <ExpenseForm
                    participants={ledger.participants}
                    disabled={controlsDisabled}
                    registering={pending?.kind === "record"}
                    onRegister={handleRegister}
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 7 }}>
                  <Card
                    component="section"
                    variant="outlined"
                    aria-labelledby="history-title"
                  >
                    <CardHeader
                      title="Expense history"
                      slotProps={{
                        title: {
                          id: "history-title",
                          component: "h2",
                          variant: "h6",
                        },
                      }}
                    />
                    <CardContent>
                      <Stack spacing={2}>
                        {actionError && (
                          <Alert severity="error">{actionError}</Alert>
                        )}
                        {ledger.expenses.length === 0 && (
                          <Typography color="text.secondary">
                            No expenses recorded.
                          </Typography>
                        )}
                        {ledger.expenses.map((expense) => (
                          <Card
                            component="article"
                            variant="outlined"
                            key={expense.id}
                          >
                            <CardHeader
                              title={expense.id}
                              subheader={
                                <>
                                  {formatCentsToDollars(expense.amountInCents)}
                                  {" · Paid by "}
                                  {names.get(expense.payerId) ??
                                    expense.payerId}
                                </>
                              }
                              slotProps={{
                                title: {
                                  component: "h3",
                                  variant: "subtitle1",
                                },
                              }}
                              action={
                                <Chip
                                  size="small"
                                  color={
                                    expense.status === "active"
                                      ? "success"
                                      : "default"
                                  }
                                  label={
                                    expense.status === "active"
                                      ? "Active"
                                      : "Reversed"
                                  }
                                />
                              }
                            />
                            <List
                              dense
                              disablePadding
                              aria-label="Expense shares"
                            >
                              {expense.shares.map(
                                ({ participantId, amountInCents }) => (
                                  <ListItem divider key={participantId}>
                                    <ListItemText
                                      primary={
                                        names.get(participantId) ??
                                        participantId
                                      }
                                    />
                                    <Typography variant="body2">
                                      {formatCentsToDollars(amountInCents)}
                                    </Typography>
                                  </ListItem>
                                ),
                              )}
                            </List>
                            {expense.status === "active" && (
                              <CardActions>
                                <Button
                                  size="small"
                                  disabled={controlsDisabled}
                                  onClick={() => void handleReverse(expense.id)}
                                >
                                  {pending?.kind === "reverse" &&
                                  pending.id === expense.id
                                    ? "Reversing…"
                                    : "Reverse expense"}
                                </Button>
                              </CardActions>
                            )}
                          </Card>
                        ))}
                      </Stack>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>
            </>
          )}
        </Stack>
      </Container>
    </>
  );
}
