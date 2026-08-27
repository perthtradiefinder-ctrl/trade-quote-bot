-- Keep test tooling outside the exposed public schema.

create schema if not exists extensions;
alter extension pgtap set schema extensions;
