/** Postgres/PostgREST codes meaning "migration 006 has not been applied yet". */
export function isMissingStudySchema(error: { code?: string } | null | undefined): boolean {
  return !!error && ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error.code ?? '');
}


