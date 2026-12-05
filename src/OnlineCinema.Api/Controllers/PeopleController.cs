using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Catalog;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/people")]
public sealed class PeopleController(CatalogService catalog) : ControllerBase
{
    [HttpGet("{id:int}")]
    public async Task<ActionResult<PersonDetailDto>> GetById(int id, CancellationToken ct)
    {
        var person = await catalog.GetPersonDetailAsync(id, User.GetUserId(), ct);
        return person is null ? NotFound(new { message = "Персона не найдена." }) : Ok(person);
    }
}
