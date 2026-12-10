// One rule for the serial_no of purchase order items, used by every screen that sends PO
// items to the backend (create manually, create from Excel, edit):
//
//   serial_no = the item's position in the final list -> 1, 2, 3, ... N
//
// It is applied to the list exactly as it is at submit time, so removed or moved rows are
// already accounted for: no gaps, no duplicates, always in the order the user sees.
export const withSerialNos = (items = []) =>
  items.map((item, index) => ({ ...item, serial_no: index + 1 }));
