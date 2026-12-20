export type StbPaperSize = "a4" | "f4";

export type StbPrintLayout = "half2" | "full";

export type StbItem = {
  itemName: string;
  specification: string;
  quantity: number;
  unit: string;
  condition: string;
  notes: string;
};

export type StbDocument = {
  id: string;
  koperasiId: string;
  stbNumber: string;
  noDo: string;
  noPo: string;
  receivedDate: string;
  receivedTime: string;
  senderName: string;
  senderAddress: string;
  receiverName: string;
  items: StbItem[];
  createdByName: string;
  receivedByName: string;
  operatorEmail: string | null;
  updatedByEmail: string | null;
  createdAt: string;
  updatedAt: string;
  voidedAt: string | null;
  voidedByEmail: string | null;
  voidReason: string | null;
};

export type StbPayloadItemInput = {
  itemName: string;
  specification?: string;
  quantity: string | number;
  unit: string;
  condition?: string;
  notes?: string;
};

export type StbPayloadInput = {
  noDo: string;
  noPo: string;
  receivedDate: string;
  receivedTime: string;
  senderName: string;
  senderAddress: string;
  receiverName: string;
  items: StbPayloadItemInput[];
  createdByName?: string;
  receivedByName?: string;
};

export type StbValidatedPayload = {
  noDo: string;
  noPo: string;
  receivedDate: string;
  receivedTime: string;
  senderName: string;
  senderAddress: string;
  receiverName: string;
  items: StbItem[];
  createdByName: string;
  receivedByName: string;
};

export type CreateStbResult = {
  id: string;
  stbNumber: string;
};

export type ListStbResult = {
  items: StbDocument[];
  totalActive: number;
  totalVoided: number;
};
