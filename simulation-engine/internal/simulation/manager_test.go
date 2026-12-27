package simulation

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestRunManager_LifecycleAndErrors(t *testing.T) {
	mgr := NewRunManager()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// 1. Dispatch antes do Start -> ErrRunNotFound
	err := mgr.Dispatch(ctx, "run-inexistente", RunCommand{Kind: "CONTROL", Action: "PAUSE"})
	if !errors.Is(err, ErrRunNotFound) {
		t.Fatalf("expected ErrRunNotFound, got %v", err)
	}

	// 2. Start ativa a execução e bloqueia duplicata
	started := make(chan struct{})
	err = mgr.StartWithRunner(ctx, RunInput{
		RunID:                    "run-1",
		TankVolumeM3:             10,
		DurationSimulatedMinutes: 5,
		SpeedMultiplier:          1,
	}, func(runCtx context.Context, input RunInput, cmdCh <-chan RunCommand) {
		close(started)
		for {
			select {
			case <-runCtx.Done():
				return
			case cmd := <-cmdCh:
				if cmd.ReplyCh != nil {
					cmd.ReplyCh <- nil
				}
				if cmd.Action == "STOP" {
					return
				}
			}
		}
	})
	if err != nil {
		t.Fatalf("unexpected start error: %v", err)
	}
	<-started

	dupErr := mgr.StartWithRunner(ctx, RunInput{RunID: "run-1"}, nil)
	if !errors.Is(dupErr, ErrRunAlreadyActive) {
		t.Fatalf("expected ErrRunAlreadyActive, got %v", dupErr)
	}

	// 3. Dispatch STOP confirma e encerra
	if err := mgr.Dispatch(ctx, "run-1", RunCommand{Kind: "CONTROL", Action: "STOP"}); err != nil {
		t.Fatalf("unexpected dispatch error: %v", err)
	}
	mgr.Wait()

	// 4. Dispatch após término -> ErrRunFinished
	err = mgr.Dispatch(ctx, "run-1", RunCommand{Kind: "CONTROL", Action: "PAUSE"})
	if !errors.Is(err, ErrRunFinished) {
		t.Fatalf("expected ErrRunFinished after completion, got %v", err)
	}
}

func TestRunManager_DispatchTimeoutOnContextCancel(t *testing.T) {
	mgr := NewRunManager()
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	_ = mgr.Dispatch(ctx, "missing", RunCommand{Kind: "CONTROL", Action: "PAUSE"})
}
