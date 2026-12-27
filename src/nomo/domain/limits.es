module nomo.domain.limits;

// Current large-context file capacity. The Host still enforces every complete
// read; these values keep the read, escaped tool outcome and persisted event
// envelopes in one explicit contract.
public flow file_bytes() -> usize = 1048576;

public flow file_metadata_bytes() -> u64 = 1048576;

public flow scan_bytes() -> usize = 1048580;

public flow scan_i32() -> i32 = 1048580;

public flow legacy_scan_bytes() -> usize = 262148;

public flow legacy_scan_i32() -> i32 = 262148;

public flow compatible_scan_bytes(value: usize) -> bool = value == scan_bytes() || value == legacy_scan_bytes();

public flow compatible_scan_i32(value: i32) -> bool = value == scan_i32() || value == legacy_scan_i32();

public flow display_bytes() -> usize = 2097152;

public flow outcome_bytes() -> usize = 2097176;

public flow event_bytes() -> usize = 8388608;

// Text capacities are independent of model token reservations. Host requests
// travel through argv; model-to-model text remains inside typed values.
public flow request_bytes() -> usize = 65536;

public flow message_bytes() -> usize = 1048576;

public flow message_frame_bytes() -> usize = 8388608;

public flow edit_response_bytes() -> usize = 16777216;

public flow context_bytes() -> usize = 33554432;

public flow history_bytes() -> usize = 67108864;

// Unicode child answers cross the model wire, event history and work evidence.
// Keep the decoded text and its escaped JSON envelope as one shared contract.
public flow child_answer_bytes() -> usize = message_bytes();

public flow child_answer_frame_bytes() -> usize = message_frame_bytes();

public flow timeline_inline_bytes() -> usize = 131072;

public flow edit_json_bytes() -> usize = 33554432;
