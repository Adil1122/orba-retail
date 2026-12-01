'use client';

import React from 'react';
import { SfDialogShell } from './SfDialogShell';

export type AddStockEntryChoice = 'new' | 'bag' | 'acc' | 'existing' | 'bulk' | 'scan';

interface AddStockEntryDialogProps {
  open: boolean;
  onClose: () => void;
  onSelect: (choice: AddStockEntryChoice) => void;
}

/**
 * Exact reproduction of focusEntry() from Orba_Retail_M14_Logic_Fixed.html:
 * Clicking "+ Add stock" opens this 6-option selection dialog first, then
 * launches the corresponding creation/receiving/scan workflow.
 */
export function AddStockEntryDialog({ open, onClose, onSelect }: AddStockEntryDialogProps) {
  const choose = (choice: AddStockEntryChoice) => {
    onClose();
    onSelect(choice);
  };

  return (
    <SfDialogShell open={open} id="focus-entry" title="Add stock" onClose={onClose}>
      <p className="sf-help">
        Choose what you are adding. Existing variants keep their original barcodes.
      </p>
      <div className="focus-entry-list">
        <button type="button" data-entry="new" onClick={() => choose('new')}>
          <b>New article</b>
          <span>Shoes · select Ladies, Men or Kids; enter sizes and colours.</span>
        </button>
        <button type="button" data-entry="bag" onClick={() => choose('bag')}>
          <b>New bag</b>
          <span>Automatically saved under Bags · pieces.</span>
        </button>
        <button type="button" data-entry="acc" onClick={() => choose('acc')}>
          <b>New shoe care</b>
          <span>Automatically saved under Shoe care · pieces.</span>
        </button>
        <button type="button" data-entry="existing" onClick={() => choose('existing')}>
          <b>Receive existing stock</b>
          <span>Add quantities to a purchase invoice.</span>
        </button>
        <button type="button" data-entry="bulk" onClick={() => choose('bulk')}>
          <b>Bulk size receiving</b>
          <span>Enter footwear sizes and colours in one matrix.</span>
        </button>
        <button type="button" data-entry="scan" onClick={() => choose('scan')}>
          <b>Scan and receive</b>
          <span>Identify an exact existing barcode.</span>
        </button>
      </div>
    </SfDialogShell>
  );
}
