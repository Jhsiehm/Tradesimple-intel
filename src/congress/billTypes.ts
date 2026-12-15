export type BillInfo = {
  id: string;
  summary?: string;
  warnings?: string[];
  actions?: { actionDate: string; text: string }[];
  title: string;
  latest: string;
  stage: string;
  updated: string;
  ladder: { stages: { name: string; reached: boolean }[]; actions: { date: string; text: string }[] };
};
