package simulation

import (
	"context"
	"errors"
	"fmt"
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

func TestRunManager_FinishedCap(t *testing.T) {
	mgr := NewRunManager()
	ctx := context.Background()
	const extra = 5
	total := maxFinishedRuns + extra

	noopRunner := func(_ context.Context, _ RunInput, _ <-chan RunCommand) {}

	for i := 0; i < total; i++ {
		runID := fmt.Sprintf("run-%d", i)
		if err := mgr.StartWithRunner(ctx, RunInput{RunID: runID}, noopRunner); err != nil {
			t.Fatalf("unexpected start error for %s: %v", runID, err)
		}
		mgr.Wait()
	}

	if len(mgr.finished) != maxFinishedRuns {
		t.Fatalf("expected finished map len %d, got %d", maxFinishedRuns, len(mgr.finished))
	}

	for i := 0; i < extra; i++ {
		runID := fmt.Sprintf("run-%d", i)
		err := mgr.Dispatch(ctx, runID, RunCommand{Kind: "CONTROL", Action: "PAUSE"})
		if !errors.Is(err, ErrRunNotFound) {
			t.Fatalf("expected evicted run %s to return ErrRunNotFound, got %v", runID, err)
		}
	}

	for _, idx := range []int{extra, total - 1} {
		runID := fmt.Sprintf("run-%d", idx)
		err := mgr.Dispatch(ctx, runID, RunCommand{Kind: "CONTROL", Action: "PAUSE"})
		if !errors.Is(err, ErrRunFinished) {
			t.Fatalf("expected retained run %s to return ErrRunFinished, got %v", runID, err)
		}
	}
}

func TestRunManager_MaxActiveRuns(t *testing.T) {
	mgr := NewRunManager()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	release := make(chan struct{})
	started := make(chan struct{}, maxActiveRuns)

	blockingRunner := func(runCtx context.Context, _ RunInput, _ <-chan RunCommand) {
		started <- struct{}{}
		select {
		case <-release:
		case <-runCtx.Done():
		}
	}

	for i := 0; i < maxActiveRuns; i++ {
		runID := fmt.Sprintf("active-run-%d", i)
		if err := mgr.StartWithRunner(ctx, RunInput{RunID: runID}, blockingRunner); err != nil {
			t.Fatalf("unexpected start error for %s: %v", runID, err)
		}
	}

	for i := 0; i < maxActiveRuns; i++ {
		<-started
	}

	err := mgr.StartWithRunner(ctx, RunInput{RunID: "overflow-run"}, blockingRunner)
	if !errors.Is(err, ErrTooManyActiveRuns) {
		t.Fatalf("expected ErrTooManyActiveRuns, got %v", err)
	}

	close(release)
	mgr.Wait()

	if err := mgr.StartWithRunner(ctx, RunInput{RunID: "after-release-run"}, func(_ context.Context, _ RunInput, _ <-chan RunCommand) {}); err != nil {
		t.Fatalf("expected start to succeed after active runs finished, got %v", err)
	}
	mgr.Wait()
}
