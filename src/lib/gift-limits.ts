// Used by the admin page in the browser too, so no database code in here.
export const MAX_BATCH = 200;
export const MAX_AMOUNT = 5000;

export interface AdminCard {
  code: string; name: string; note: string; amount: number; balance: number; active: boolean; made: string;
}
