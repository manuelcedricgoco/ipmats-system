const IMPLEMENTING_OFFICE_TYPES = new Set(['district_engineering_office', 'field_office']);

export function activeImplementingOffices(agencies = []) {
  return agencies.filter((agency) => agency.is_active === true && IMPLEMENTING_OFFICE_TYPES.has(agency.office_type));
}
