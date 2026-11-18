import { getMatrixArcana, type Matrix } from '@ezokot/core/browser';
import { cx } from '../lib/cx';
import { KEY_ROWS, PURPOSE_ROWS, rowNumbers } from '../lib/matrixChart';
import { ListSection } from './Blocks';

/**
 * Расшифровка схемы без толкования: зона, отточие, числа (и аркан, если точка одна). Ниже
 * предназначения сеткой. Это то, что сравнивают между собой, поэтому крупно и в одном месте.
 */
export function MatrixKey({ matrix, className }: { matrix: Matrix; className?: string }) {
  return (
    <div className={cx('flex shrink-0 flex-col gap-5', className)}>
      <ListSection title="Ключевые точки">
        <ul className="m-0 list-none p-0">
          {KEY_ROWS.map((row) => {
            const single = row.ids.length === 1 ? row.ids[0] : undefined;
            return (
              <li key={row.title} className="flex min-h-[38px] items-baseline gap-2 py-1.5">
                <span className="min-w-0 font-serif text-[17px] leading-[22px]">{row.title}</span>
                <span aria-hidden className="leader" />
                <span className="shrink-0 text-right font-serif text-[17px] leading-[22px] font-bold">
                  {rowNumbers(matrix, row)}
                  {single && (
                    <span className="font-normal whitespace-nowrap text-grey italic">
                      {' '}
                      · {getMatrixArcana(matrix[single]).name_ru}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </ListSection>
      <ListSection title="Предназначение">
        <dl className="m-0 mt-2 grid grid-cols-3 gap-x-3 gap-y-3">
          {PURPOSE_ROWS.map((row) => (
            <div key={row.title} className="flex flex-col">
              <dt className="label text-[10px]">{row.title}</dt>
              <dd className="m-0 font-serif text-[22px] leading-7 font-bold">
                {rowNumbers(matrix, row)}
              </dd>
            </div>
          ))}
        </dl>
      </ListSection>
    </div>
  );
}
