package messaging

import (
	"errors"
	"simulador-ras/simulation-engine/internal/simulation"
	"testing"
)

func TestDecideCommandDelivery(t *testing.T) {
	if got := DecideCommandDelivery(nil, 0, 5); got != DeliveryAck {
		t.Fatalf("expected DeliveryAck on nil, got %v", got)
	}
	if got := DecideCommandDelivery(simulation.ErrRunFinished, 0, 5); got != DeliveryAck {
		t.Fatalf("expected DeliveryAck on ErrRunFinished, got %v", got)
	}
	if got := DecideCommandDelivery(simulation.ErrRunNotFound, 2, 5); got != DeliveryRetry {
		t.Fatalf("expected DeliveryRetry on ErrRunNotFound < max, got %v", got)
	}
	if got := DecideCommandDelivery(simulation.ErrRunNotFound, 5, 5); got != DeliveryDLQ {
		t.Fatalf("expected DeliveryDLQ on ErrRunNotFound >= max, got %v", got)
	}
	if got := DecideCommandDelivery(errors.New("other"), 0, 5); got != DeliveryDLQ {
		t.Fatalf("expected DeliveryDLQ on unexpected error, got %v", got)
	}
}
