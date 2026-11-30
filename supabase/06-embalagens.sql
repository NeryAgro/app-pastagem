-- Agro Express Pasto: embalagem maior de cada produto (L ou kg), usada para arredondar os volumes do resumo.
-- Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
alter table public.produtos add column if not exists embalagem numeric;

update public.produtos set embalagem = v.emb from (values
  ('disparo-ultra-s',20),('dominum-xt-s',10),('garlon-480-br',20),('jaguar-ultra-s',20),('juvix',10),('navius',0.5),
  ('padron',20),('palace-ultra-s',20),('panoramic-ultra-s',20),('planador-xt-s',10),('stopper-xt-s',10),
  ('tordon-ultra-s',20),('trueno-xt-s',10),('truper',20),
  ('tecnologia-ultra-s',20),('tecnologia-xt-s',10),('oleo-mineral',20),('redutor-ph',1),('metsulfuron',1),('2-4-d',20)
) as v(id, emb) where public.produtos.id = v.id and public.produtos.embalagem is null;
