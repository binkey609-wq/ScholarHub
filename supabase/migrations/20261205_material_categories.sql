alter table public.materials add column if not exists material_type text not null default 'notes' check (material_type in ('notes','papers'));
