export default function Home() {
  return (
    <section className="hero">
      <div>
        <small>Совместная аренда · 18+</small>
        <h1>С кем жить и где жить</h1>
        <p>
          Сравните привычки, соберите группу и выберите квартиру, которая по
          карману каждому.
        </p>
        <div className="row">
          <a className="btn" href="/people">
            Найти соседа
          </a>
          <a className="btn alt" href="/housing">
            Найти жильё
          </a>
        </div>
      </div>
      <svg viewBox="0 0 360 330" aria-hidden>
        <path fill="#e7b379" d="M25 295V145L160 24l139 121v150Z" />
        <path fill="#205948" d="M132 295V170l98-92 103 92v125Z" />
        <path
          fill="#fffaed"
          d="M181 295v-58a48 48 0 0 1 96 0v58ZM60 155h44v55H60z"
        />
        <circle fill="#cc6949" cx="282" cy="48" r="31" />
        <path
          stroke="#283e37"
          strokeWidth="5"
          d="M6 295h348M82 155v55m-22-27h44m125 9v103"
        />
      </svg>
    </section>
  );
}
