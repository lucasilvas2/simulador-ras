package simulation

import (
	"context"
	"testing"
)

type fakeEventSink struct {
	eventsApplied []EventAppliedData
	batches       []TelemetryBatchData
	alerts        []AlertData
	completed     []RunResult
}

func (f *fakeEventSink) PublishEventApplied(_ context.Context, data EventAppliedData) error {
	f.eventsApplied = append(f.eventsApplied, data)
	return nil
}

func (f *fakeEventSink) PublishTelemetryBatch(_ context.Context, batch TelemetryBatchData) error {
	f.batches = append(f.batches, batch)
	return nil
}

func (f *fakeEventSink) PublishAlert(_ context.Context, alert AlertData) error {
	f.alerts = append(f.alerts, alert)
	return nil
}

func (f *fakeEventSink) PublishRunCompleted(_ context.Context, result RunResult) error {
	f.completed = append(f.completed, result)
	return nil
}

type fakeDeduplicator struct {
	allow bool
}

func (f *fakeDeduplicator) ShouldEmit(_ context.Context, _, _, _ string) (bool, error) {
	return f.allow, nil
}

func TestPortsInterfaceCompliance(t *testing.T) {
	var sink EventSink = &fakeEventSink{}
	var dedup AlertDeduplicator = &fakeDeduplicator{allow: true}

	if err := sink.PublishEventApplied(context.Background(), EventAppliedData{RunId: "run-1", Kind: "RUN_TEST", Status: "APPLIED"}); err != nil {
		t.Fatalf("Failed to publish event applied: %v", err)
	}

	ok, err := dedup.ShouldEmit(context.Background(), "run-1", "DOBelowCriticalThreshold", "CRITICAL")
	if err != nil || !ok {
		t.Fatalf("Failed to check deduplication: %v", err)
	}
}
