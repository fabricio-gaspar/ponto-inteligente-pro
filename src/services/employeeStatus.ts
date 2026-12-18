export type EmployeeStatus = 'ativo' | 'inativo' | 'desligado';

export function employeeStatus(employee: { ativo: boolean; data_demissao: string | null }): EmployeeStatus {
  if (employee.ativo) return 'ativo';
  return employee.data_demissao ? 'desligado' : 'inativo';
}
