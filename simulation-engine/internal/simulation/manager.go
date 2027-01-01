package simulation

import (
	"context"
	"errors"
	"sync"
)

const (
	maxFinishedRuns = 1000
	maxActiveRuns   = 20
)

var (
	ErrRunNotFound       = errors.New("simulation run not found")
	ErrRunFinished       = errors.New("simulation run already finished")
	ErrRunAlreadyActive  = errors.New("simulation run already active")
	ErrTooManyActiveRuns = errors.New("too many active simulation runs")
)

type runHandle struct {
	cmdChan chan RunCommand
	done    chan struct{}
}

// RunnerFunc define a assinatura da goroutine executra de uma simulacao
type RunnerFunc func(ctx context.Context, input RunInput, cmdCh <-chan RunCommand)

// RunManager gerencia execucoes ativas e roteia comandos de forma concorrente e segura
type RunManager struct {
	mu            sync.RWMutex
	active        map[string]*runHandle
	finished      map[string]struct{}
	finishedOrder []string
	wg            sync.WaitGroup
}

// NewRunManager cria um gererenciador de execucoes
func NewRunManager() *RunManager {
	return &RunManager{
		active:   make(map[string]*runHandle),
		finished: make(map[string]struct{}),
	}
}

// Start registra e inicia uma nova execucao usando RunWithCommands.
func (m *RunManager) Start(ctx context.Context, input RunInput) error {
	return m.StartWithRunner(ctx, input, RunWithCommands)
}

// StartWithRunner inicia uma nova execucao com o runner fornecido
func (m *RunManager) StartWithRunner(ctx context.Context, input RunInput, runner RunnerFunc) error {
	m.mu.Lock()
	if _, ok := m.active[input.RunID]; ok {
		m.mu.Unlock()
		return ErrRunAlreadyActive
	}
	if len(m.active) >= maxActiveRuns {
		m.mu.Unlock()
		return ErrTooManyActiveRuns
	}

	handle := &runHandle{
		cmdChan: make(chan RunCommand),
		done:    make(chan struct{}),
	}
	m.removeFinishedLocked(input.RunID)
	m.active[input.RunID] = handle
	m.wg.Add(1)
	m.mu.Unlock()

	go func() {
		defer m.wg.Done()
		defer func() {
			m.mu.Lock()
			delete(m.active, input.RunID)
			m.recordFinishedLocked(input.RunID)
			m.mu.Unlock()
			close(handle.done)
		}()
		if runner != nil {
			runner(ctx, input, handle.cmdChan)
		}

	}()

	return nil
}

// Dispatch envia um comando para uma execucao ativa
func (m *RunManager) Dispatch(ctx context.Context, runID string, cmd RunCommand) error {
	m.mu.RLock()
	handle, ok := m.active[runID]
	_, wasFinished := m.finished[runID]
	m.mu.RUnlock()

	if !ok {
		if wasFinished {
			return ErrRunFinished
		}
		return ErrRunNotFound
	}

	if cmd.ReplyCh == nil {
		cmd.ReplyCh = make(chan error, 1)
	}

	// verifica se o ator ja encerrou a execucao antes de enviar o comando
	select {
	case <-handle.done:
		return ErrRunFinished
	default:
	}

	select {
	case <-handle.done:
		return ErrRunFinished
	case <-ctx.Done():
		return ctx.Err()
	case handle.cmdChan <- cmd:
	}

	select {
	case <-handle.done:
		return ErrRunFinished
	case <-ctx.Done():
		return ctx.Err()
	case err := <-cmd.ReplyCh:
		return err
	}

}

// Wait aguarda todas as execucoes ativas terminarem
func (m *RunManager) Wait() {
	m.wg.Wait()
}

func (m *RunManager) removeFinishedLocked(runID string) {
	if _, ok := m.finished[runID]; !ok {
		return
	}
	delete(m.finished, runID)
	for i, id := range m.finishedOrder {
		if id == runID {
			m.finishedOrder = append(m.finishedOrder[:i], m.finishedOrder[i+1:]...)
			break
		}
	}
}

func (m *RunManager) recordFinishedLocked(runID string) {
	if _, ok := m.finished[runID]; ok {
		return
	}
	m.finished[runID] = struct{}{}
	m.finishedOrder = append(m.finishedOrder, runID)
	for len(m.finishedOrder) > maxFinishedRuns {
		oldest := m.finishedOrder[0]
		m.finishedOrder[0] = ""
		m.finishedOrder = m.finishedOrder[1:]
		delete(m.finished, oldest)
	}
}
