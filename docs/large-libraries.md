# Large libraries

How to try the library at the size real projects reach (thousands of services), and what keeps it from slowing down as it grows.

## A sample library

```
python manage.py arches_iiif_sample_library                          # 1000 services, about 20 images each
python manage.py arches_iiif_sample_library --services 2000 --images 20 --seed 1
python manage.py arches_iiif_sample_library --remove                 # removes every sample service
```

Sample services are made up: titles such as "Ledger of the north shore 00042", a summary on most, a mix of statuses (mostly drafts, some published with or without edits waiting, some linked to or copied from a partner), a section on every third service, and creation and edit dates over the past three years. Their images are on a sample partner server, "Sample image server (made-up)", at `https://sample.invalid/iiif/3/`, an address that can't resolve, so their thumbnails don't load. That server is how `--remove` finds them again: it removes the services on it, their images, sections and versions, and the server, and never touches other services. Running it again adds more, numbered on from those there. The same `--seed` makes the same library.

Both refresh Postgres' statistics for the tables they change (`ANALYZE`). Without that, Postgres keeps planning for the old sizes: after 2000 services were removed, the 9 left took 7 s a page instead of 0.4 s.

## Timing the lists

```
python manage.py arches_iiif_time_lists --runs 3
```

Runs the library's list requests (plain, by title, page 20, a word search, a status search, edited in 30 days, one server), the image servers list and, with a sample library, a server's **Used by** list, against the current database. It prints, for each, the status, how many matched, the median time in ms and the number of queries. It prints no titles or other data.

## Queries don't grow with the library

`tests/test_large_library.py` checks that a page of the library, a searched and sorted page, a page of a server's services and a server each take the same number of queries with 10 services as with 40. A service's partner servers and annotated resource counts are looked up once for the page (`page_lookups()` in `api/serializers.py`), not once a service.

## Where it stands

With 2009 services and about 40,000 images on a laptop (January 2027), the number of queries a page stays at 5, but the list query itself is slow:

| Request | Matched | ms |
|---|---|---|
| library | 2009 | 1948 |
| library, by title | 2009 | 2731 |
| library, page 20 | 2009 | 6125 |
| library, search a word | 165 | 13605 |
| library, search a status | 1268 | 7601 |
| library, edited in 30 days | 261 | 546 |
| library, one server | 2000 | 6881 |
| used by, first page | 2000 | 853 |
| used by, filtered | 158 | 2205 |

Each of the list's per-service figures is quick on its own (image and section counts 40 ms, annotated images 60 ms for all 2009), but together, as joins grouped per service, they are not: adding the annotated image count to the others takes a page from about 1.2 s to 7 s. Counting with subqueries, which Postgres works out for the 24 services shown rather than all of them, and looking up annotated images for the page only, are the next steps.
