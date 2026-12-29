namespace Shop.Core {
    /// <summary>Sells <c>things</c>.</summary>
    /// <remarks>See <see cref="Shop.Core.Service.Price"/>.</remarks>
    public abstract class Service {
        /// <summary>Price, in cents.</summary>
        public int Price { get; private set; }
        /// <summary>Raised on a sale.</summary>
        public event System.EventHandler Sold;
    }
}
